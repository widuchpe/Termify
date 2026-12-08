async function loadSalonCatalog(salon) {
  DB.services = [];
  DB.employees = [];
  const salonID = salon.supabase_id || salon.id;
  const services = await sb.get('services', 'salon_id=eq.' + encodeURIComponent(salonID) + '&order=created_at.asc');
  if (DB.activeSalon !== salon) return;
  DB.services = services.map(service => ({
    id: service.id, name: service.name, dur: service.duration || '',
    price: service.price == null ? 'Cena do uzgodnienia' : new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(service.price),
    icon: '✦'
  }));
  if (!DB.services.length) toast('Salon nie udostępnił jeszcze usług do rezerwacji.');
}


// ─── DATA ───
const SALONS = [];

const SERVICES_BY_TYPE = {
  beauty: [{name:'Manicure hybrydowy',dur:'60 min',price:'120 zl',icon:'💅'},{name:'Manicure klasyczny',dur:'45 min',price:'80 zl',icon:'💅'},{name:'Pedicure',dur:'75 min',price:'100 zl',icon:'🦶'},{name:'Przedluzanie rzes',dur:'90 min',price:'180 zl',icon:'👁️'},{name:'Stylizacja brwi',dur:'45 min',price:'70 zl',icon:'✨'}],
  barber: [{name:'Strzyzenie',dur:'30 min',price:'50 zl',icon:'✂️'},{name:'Broda klasyczna',dur:'20 min',price:'40 zl',icon:'🪒'},{name:'Strzyzenie + broda',dur:'50 min',price:'80 zl',icon:'✂️'},{name:'Hot towel shave',dur:'40 min',price:'70 zl',icon:'🪒'}],
  hair: [{name:'Strzyzenie damskie',dur:'60 min',price:'80 zl',icon:'✂️'},{name:'Farbowanie',dur:'120 min',price:'200 zl',icon:'🎨'},{name:'Keratynowe prostowanie',dur:'180 min',price:'350 zl',icon:'💇'},{name:'Ondulacja',dur:'90 min',price:'120 zl',icon:'💇'}],
};

const DB = {
  tab: 'owner',
  industry: 'beauty',
  salon_id: null,
  employees: [],
  clients: [],
  appointments: [],
  pending: [],
  handled: [],
  chats: {},
  activeChatId: null,
  weekOffset: 0,
  activeSalon: null,
  activeFilter: 'Wszystkie',
  selSvc: null,
  selEmp: null,
  selDate: null,
  selTime: null,
  bookingMode: false,
  nextId: 300,
  blocks: [],
  ratings: [],
};

// ─── UTILS ───
function today() { return TermifyCore.dateKey(); }
function tomorrow() { const d = new Date(); d.setDate(d.getDate()+1); return TermifyCore.dateKey(d); }
function daysAhead(n) { const d = new Date(); d.setDate(d.getDate()+n); return TermifyCore.dateKey(d); }
function getClient(id) { return DB.clients.find(c => c.id === id); }
function initials(name) { return String(name || '').trim().split(/\s+/).map(w => w[0] || '').join('').substring(0,2).toUpperCase(); }

const SVC_COLORS = {
  'Manicure hybrydowy':'ca-rose','Manicure klasyczny':'ca-rose','Manicure':'ca-rose',
  'Pedicure':'ca-amber','Pedicure hybrydowy':'ca-amber',
  'Przedluzanie rzes':'ca-purple','Stylizacja brwi':'ca-purple','Rzesy':'ca-purple','Brwi':'ca-purple',
};

// ─── AUTH ───
let loginTab = 'owner';

function setLoginTab(tab, el) {
  const changed = loginTab !== tab;
  loginTab = tab;
  document.querySelectorAll('.login-tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  document.querySelectorAll('.login-tab').forEach(button => button.setAttribute('aria-pressed', String(button === el)));
  const link = document.getElementById('register-link');
  if (link) link.textContent = tab === 'owner' ? 'Zarejestruj salon' : 'Zarejestruj się';
  updateLoginPresentation(changed);
}

function updateLoginPresentation(animate = false) {
  const copy = {
    pl: ['Salon', 'Twój salon.\nW dobrych rękach.', 'Wizyty, klienci i plan dnia w jednym miejscu.', 'Twój czas.\nNa coś dobrego.', 'Znajdź swój salon i umów chwilę dla siebie.', 'Zarejestruj salon', 'Zarejestruj się'],
    en: ['Salon', 'Your salon.\nIn good hands.', 'Appointments, clients and your day in one place.', 'Your time.\nFor something good.', 'Find your salon and book some time for yourself.', 'Register your salon', 'Sign up'],
    de: ['Salon', 'Dein Salon.\nIn guten Händen.', 'Termine, Kunden und dein Tag an einem Ort.', 'Deine Zeit.\nFür etwas Gutes.', 'Finde deinen Salon und buche Zeit für dich.', 'Salon registrieren', 'Registrieren'],
    uk: ['Салон', 'Ваш салон.\nУ надійних руках.', 'Записи, клієнти та план дня в одному місці.', 'Ваш час.\nДля себе.', 'Знайдіть свій салон і забронюйте час для себе.', 'Зареєструвати салон', 'Зареєструватися'],
    cs: ['Salon', 'Tvůj salon.\nV dobrých rukou.', 'Termíny, klienti a plán dne na jednom místě.', 'Tvůj čas.\nNa něco příjemného.', 'Najdi svůj salon a rezervuj si chvíli pro sebe.', 'Registrovat salon', 'Registrovat se']
  }[LANG] || null;
  if (!copy) return;
  const isClient = loginTab === 'client';
  const screen = document.getElementById('s-login');
  if (screen) screen.dataset.role = isClient ? 'client' : 'owner';
  const title = document.getElementById('auth-role-title');
  const description = document.getElementById('auth-role-description');
  if (title) title.textContent = copy[isClient ? 3 : 1];
  if (description) description.textContent = copy[isClient ? 4 : 2];
  const ownerTab = document.querySelector('.login-tab:first-child');
  if (ownerTab) ownerTab.textContent = copy[0];
  const link = document.getElementById('register-link');
  if (link) link.textContent = copy[isClient ? 6 : 5];
  const panel = document.querySelector('.auth-role-copy');
  if (panel && animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    panel.getAnimations().forEach(animation => animation.cancel());
    panel.animate([
      { opacity: 0, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'translateY(0)' }
    ], { duration: 280, easing: 'ease-out' });
  }
}

// ─── AUTH ───
let currentUser = null;
let currentSalon = null;

async function doLogin() {
  const emailField = document.getElementById('login-email');
  const email = emailField.value.trim();
  const password = document.getElementById('login-pass').value;
  if (!email || !emailField.checkValidity() || !password) throw new Error('Podaj poprawny email i hasło.');
  const response = await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token || !data.user) throw new Error('Nie udało się zalogować. Sprawdź email i hasło.');
  clearSession();
  saveSession(data, loginTab);
  document.getElementById('login-pass').value = '';
  if (loginTab === 'owner') await loadOwnerData();
  else enterClientPanel();
}

async function loadOwnerData() {
  try {
    // Krok 1: pobierz profil
    const profiles = await sb.get('profiles', `id=eq.${currentUser.id}`);


    if (profiles.length && profiles[0].salon_id) {
      // Krok 2: pobierz salon
      const salons = await sb.get('salons', `id=eq.${profiles[0].salon_id}`);
      // Załaduj token SMSAPI


      if (salons.length) {
        currentSalon = salons[0];
        DB.salon_id = currentSalon.id;
        DB.industry = currentSalon.industry || 'beauty';

        const salonNameEl = document.getElementById('sidebar-salon-name');
        if (salonNameEl) salonNameEl.textContent = currentSalon.name;

        // Wypelnij pola ustawien prawdziwymi danymi salonu
        setTimeout(() => {
          const sn = document.getElementById('set-salon-name');
          const sa = document.getElementById('set-salon-addr');
          const sp = document.getElementById('set-salon-phone');
          const se = document.getElementById('set-salon-email');
          if (sn) sn.value = currentSalon.name || '';
          if (sa) sa.value = currentSalon.address || currentSalon.addr || '';
          if (sp) sp.value = currentSalon.phone || '';
          if (se) se.value = currentSalon.email || '';
        }, 200);

        await loadRealData();
      }
    } else {

      // Spróbuj znaleźć salon po emailu
      const salons = await sb.get('salons', `owner_email=eq.${currentUser.email}`);
      if (salons.length) {
        currentSalon = salons[0];
        DB.salon_id = currentSalon.id;
        DB.industry = currentSalon.industry || 'beauty';
        const salonNameEl = document.getElementById('sidebar-salon-name');
        if (salonNameEl) salonNameEl.textContent = currentSalon.name;
        await loadRealData();
      } else {
        // Nowy salon — wyczyść demo
        DB.clients = [];
        DB.appointments = [];
        DB.pending = [];
        DB.employees = [];
        toast('Witaj! Dodaj pierwszego klienta aby zacząć.');
      }
    }
  } catch(e) {
    throw e;
  }

  enterOwnerPanel();
  // Wczytaj ustawienie zadatku do przelacznika
  if (currentSalon) {
    DB.requireDepositNew = currentSalon.require_deposit_new !== false;
    setTimeout(() => {
      const t = document.getElementById('setting-deposit-new');
      if (t) t.checked = DB.requireDepositNew;
    }, 300);
  }
  // Policz nieodczytane wiadomosci w tle (badge na zakladce Wiadomosci)
  if (currentSalon?.id) {
    setTimeout(() => { try { countUnreadChats(); } catch(e){} }, 800);
    // Odswiezaj badge co 30s (nowe wiadomosci od klientek)
    if (!window._chatBadgeTimer) {
      window._chatBadgeTimer = setInterval(() => {
        if (currentSalon?.id) { try { countUnreadChats(); } catch(e){} }
      }, 30000);
    }
  }
}

// Wybór planu (Basic/Pro) — płatności podłączymy przy Stripe
function selectPlan(plan) {
  const nazwa = plan === 'pro' ? 'Pro (149 zł/mies.)' : 'Basic (99 zł/mies.)';
  const html = `
    <div style="font-size:34px;text-align:center;margin-bottom:10px">${plan==='pro'?'⭐':'✨'}</div>
    <div style="font-family:-apple-system,Inter,sans-serif;font-size:20px;font-weight:600;text-align:center;margin-bottom:6px">Plan ${plan==='pro'?'Pro':'Basic'}</div>
    <div style="font-size:13.5px;color:var(--t2);text-align:center;margin-bottom:20px;line-height:1.5">Wybrałeś plan <b>${nazwa}</b>. Portal płatności uruchomimy wkrótce — dostaniesz 14 dni za darmo na start.</div>
    <button onclick="closeSimpleModal()" style="width:100%;padding:13px;border:none;border-radius:100px;background:#522F1C;color:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Rozumiem</button>
  `;
  showSimpleModal(html);
}

// Zapis ustawienia zadatku dla nowych klientow (opcja C)
async function saveDepositSetting(enabled) {
  DB.requireDepositNew = enabled;
  if (currentSalon?.id) {
    try {
      await sb.patch('salons', currentSalon.id, { require_deposit_new: enabled });
      toast(enabled ? 'Zadatek dla nowych: włączony' : 'Zadatek dla nowych: wyłączony');
    } catch(e) { toast('Nie udało się zapisać: ' + e.message); }
  }
}

// Lekkie liczenie nieodczytanych (bez renderowania listy) — dla badge przy starcie
async function countUnreadChats() {
  const sid = currentSalon?.id;
  if (!sid) return;
  let msgs = [], reads = {};
  try {
    msgs = await sb.get('messages', `salon_id=eq.${sid}&direction=eq.client&select=client_id,created_at`);
    const r = await sb.get('chat_reads', `salon_id=eq.${sid}&select=client_id,last_read_at`);
    (r||[]).forEach(x => { reads[x.client_id] = new Date(x.last_read_at).getTime(); });
  } catch(e) { return; }
  let total = 0;
  (msgs||[]).forEach(m => {
    if (new Date(m.created_at).getTime() > (reads[m.client_id]||0)) total++;
  });
  DB.chatUnreadTotal = total;
  updateChatBadge();
}

async function loadRealData() {
  try {
    // Wyczyść demo dane
    DB.clients = [];
    DB.appointments = [];
    DB.pending = [];
    DB.handled = [];
    DB.employees = [];
    DB.chats = {};
    DB.ratings = [];
    DB.blocks = [];

    // Pobierz klientów
    const clients = await sb.get('clients', `salon_id=eq.${DB.salon_id}&order=created_at.desc`);
    DB.clients = clients.map((c, i) => ({
      id: i + 1,
      supabase_id: c.id,
      name: c.name,
      phone: c.phone || '',
      email: c.email || '',
      visits: c.visits || 0,
      note: c.note || '',
      status: c.status || 'neutral'
    }));
    DB.nextId = DB.clients.length + 100;

    // Pobierz pracowników
    const employees = await sb.get('employees', `salon_id=eq.${DB.salon_id}&order=created_at.asc`);
    if (employees.length) {
      DB.employees = employees.map((e, i) => ({
        id: i + 1,
        supabase_id: e.id,
        name: e.name,
        role: e.role || 'employee',
        color: e.color || '#522F1C',
        services: e.services || [],
        active: e.active !== false,
        can_see_all: e.can_see_all !== false
      }));
    } else {
      // Dodaj właściciela jako pierwszy rekord
      DB.employees = [{
        id: 1,
        name: currentSalon.name,
        role: 'owner',
        color: '#522F1C',
        services: [],
        active: true,
        can_see_all: true
      }];
    }

    // Pobierz wizyty
    const appts = await sb.get('appointments', `salon_id=eq.${DB.salon_id}&order=date.desc&limit=100`);
    DB.appointments = appts.map((a, i) => ({
      id: i + 1,
      supabase_id: a.id,
      cid: DB.clients.find(c => c.supabase_id === a.client_id)?.id || 1,
      svc: a.service,
      date: a.date,
      time: a.time,
      status: a.status || 'confirmed',
      eid: DB.employees.find(e => e.supabase_id === a.employee_id)?.id || 1
    }));

    // Pobierz oczekujące rezerwacje
    const pending = await sb.get('pending_bookings', `salon_id=eq.${DB.salon_id}&status=in.(pending,awaiting_deposit)&order=created_at.desc`);
    DB.pending = pending.map((p, i) => ({
      id: i + 500,
      supabase_id: p.id,
      name: p.client_name,
      phone: p.client_phone,
      svc: p.service,
      date: p.date,
      time: p.time,
      note: p.note || '',
      employee_id: p.employee_id || null,
      status: p.status
    }));

    console.log(`Załadowano: ${DB.clients.length} klientów, ${DB.appointments.length} wizyt, ${DB.pending.length} oczekujących`);

    // Załaduj usługi
    const services = await sb.get('services', `salon_id=eq.${DB.salon_id}&order=created_at.asc`);
    if (services.length) {
      DB.services = services.map(s => ({
        id: s.id, name: s.name, dur: s.duration || '60 min', price: s.price ? s.price + ' zł' : '100 zł'
      }));
    }

    // Załaduj godziny pracy
    const hours = await sb.get('working_hours', `salon_id=eq.${DB.salon_id}`);
    if (hours.length) {
      DB.hours = {};
      hours.forEach(h => {
        DB.hours[h.day] = { open: h.is_open, from: h.time_from, to: h.time_to };
      });
    }
  } catch(e) {
    throw new Error('Nie udało się wczytać danych salonu. Spróbuj ponownie.');
  }
}

function enterOwnerPanel() {
  showScreen('s-owner');
  initOwnerDashboard();
  renderPending();
  renderChatThreads();
  updateBadges();
  initRevChart();
  loadProfile();
  updateSalonLink();
}

function enterClientPanel() {
  showScreen('s-client');
  const name = localStorage.getItem('termify_name') || currentUser?.user_metadata?.full_name || 'Klient';
  const av = document.getElementById('client-av');
  const nameTop = document.getElementById('client-name-top');
  if (av) av.innerHTML = clientAvatarHTML(name);
  if (nameTop) { nameTop.textContent = `Cześć, ${name.split(' ')[0]}!`; nameTop.style.display = 'block'; }

  // Załaduj salony z Supabase
  loadClientSalons().then(async () => {
    if (!(await checkSalonParam())) clientTab('discover');
  }).catch(error => toast(error.message));
}

async function loadClientSalons() {
  window.REAL_SALONS = [];
  try {
    const salons = await sb.get('salons', 'select=id,name,industry,address,phone,created_at&order=created_at.desc');
    if (salons.length > 0) {
      // Read the public catalog in pages so filters use actual offered services.
      const services = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await sb.get('services', 'select=id,salon_id,name&order=id.asc&limit=1000&offset=' + offset);
        services.push(...page);
        if (page.length < 1000) break;
      }
      // Zamień salony z Supabase na format SALONS
      const mapped = salons.map((s, i) => ({
        id: i + 100,
        supabase_id: s.id,
        name: s.name,
        type: s.industry || 'beauty',
        addr: s.address || 'Polska',
        phone: s.phone || '',
        rating: '—',
        reviews: 0,
        emoji: getIndustryEmoji(s.industry),
        color: '#1a1a1a',
        color2: '#333',
        open: null,
        services: services.filter(service => String(service.salon_id) === String(s.id)),
        tags: services.filter(service => String(service.salon_id) === String(s.id)).map(service => service.name),
      }));
      // Zastąp demo salony prawdziwymi jeśli są
      if (mapped.length > 0) {
        window.REAL_SALONS = mapped;
      }
    }
  } catch(e) {
    throw new Error('Nie udało się wczytać salonów. Sprawdź połączenie.');
  }
}

function getIndustryEmoji(industry) {
  const map = { beauty:'💅', barber:'✂️', hair:'💇', spa:'🧖', cosmet:'✨' };
  return map[industry] || '🏪';
}

function getIndustryTags(industry) {
  const map = {
    beauty: ['Manicure','Pedicure','Rzęsy'],
    barber: ['Strzyżenie','Broda','Golenie'],
    hair: ['Strzyżenie','Farbowanie','Koloryzacja'],
    spa: ['Masaż','Peeling','Relaks'],
    cosmet: ['Twarz','Zabieg','Pielęgnacja'],
  };
  return map[industry] || ['Usługi'];
}

let activeClientTab = 'discover';

function clientTab(tab) {
  activeClientTab = tab;
  if (tab !== 'discover' && DB.staffBooking) {
    DB.selSvc = null;
    DB.slotRequest = (DB.slotRequest || 0) + 1;
  }
  // Aktualizuj przyciski
  document.querySelectorAll('.client-bottom-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`ctab-${tab}`);
  if (btn) btn.classList.add('active');

  const content = document.getElementById('client-content');
  if (!content) return;

  if (tab === 'discover') renderClientDiscover(content);
  else if (tab === 'visits') renderClientVisits(content);
  else if (tab === 'chat') renderClientChat(content);
  else if (tab === 'profile') renderClientProfile(content);
}

function renderClientDiscover(el) {
  DB.discoveryCategory = '';
  el.innerHTML = '<div class="discover-page">' +
    '<header class="discover-heading"><h1>Znajdź swój salon.</h1><p>Twoja usługa. Twoje miejsce. Chwila dla Ciebie.</p></header>' +
    '<section class="discovery-filters" aria-label="Wyszukiwanie salonów"><div class="discovery-search">' + modernIcon('search') +
    '<input id="discovery-search" type="search" aria-label="Szukaj salonu lub usługi" placeholder="Szukaj salonu lub usługi" oninput="filterClientSalons(this.value)"></div>' +
    '<div class="discovery-categories" aria-label="Kategorie usług">' +
    ['Wszystkie','Manicure','Pedicure','Rzęsy','Brwi','Barber','Fryzjer'].map((category, index) =>
      '<button class="category-chip' + (index === 0 ? ' selected' : '') + '" aria-pressed="' + (index === 0) +
      '" data-category="' + (index === 0 ? '' : category) + '" onclick="selectDiscoveryCategory(this)">' + category + '</button>'
    ).join('') + '</div></section>' +
    '<div class="discovery-section-heading"><h2>Wybierz salon</h2><span id="discovery-count" aria-live="polite"></span></div>' +
    '<div id="client-salons-grid" class="discovery-grid"></div>' +
    '</div>';
  renderClientSalonsGrid('');
}

function renderClientSalonsGrid(query) {
  const el = document.getElementById('client-salons-grid');
  if (!el) return;
  const source = window.REAL_SALONS || [];
  const filtered = TermifyCore.filterSalons(source, query, DB.discoveryCategory || '');
  const count = document.getElementById('discovery-count');
  if (count) count.textContent = 'Wyniki: ' + filtered.length;
  if (!filtered.length) {
    el.innerHTML = '<div class="discovery-empty">' + modernIcon('search') +
      '<h3>' + (source.length ? 'Jeszcze nie to miejsce?' : 'Tu pojawią się salony') + '</h3>' +
      '<p>' + (source.length ? 'Spróbuj innej nazwy lub zmień kategorię.' : 'Oferta będzie dostępna, gdy salony dołączą do Termify.') + '</p></div>';
    return;
  }
  const escape = TermifyCore.escapeHTML;
  el.innerHTML = filtered.map((salon, index) => {
    const industry = { beauty: 'Beauty', barber: 'Barber', hair: 'Fryzjer', spa: 'SPA', cosmet: 'Kosmetyka' }[salon.type] || 'Salon';
    const tags = [...new Set(salon.tags || [])];
    return '<button type="button" class="place-card tone-' + (index % 3) + '" data-salon-id="' + escape(salon.id) +
      '" onclick="openClientSalon(Number(this.dataset.salonId))" aria-label="' + escape('Zobacz usługi: ' + salon.name) + '">' +
      '<span class="place-card-heading"><span class="place-art" aria-hidden="true"><span class="place-monogram">' + escape(initials(salon.name)) + '</span></span>' +
      '<span class="place-identity"><span class="place-industry">' + escape(industry) + '</span><span class="place-name">' + escape(salon.name) + '</span>' +
      '<span class="place-address">' + modernIcon('pin') + '<span>' + escape(salon.addr || 'Adres w profilu salonu') + '</span></span></span></span>' +
      '<span class="place-tags">' + tags.slice(0, 3).map(tag => '<span>' + escape(tag) + '</span>').join('') + '</span>' +
      '<span class="place-footer"><span class="place-service-count">' + (tags.length ? 'Usługi w ofercie: ' + tags.length : 'Poznaj ofertę salonu') +
      '</span><span class="place-cta">Zobacz usługi ' + modernIcon('arrow') + '</span></span></button>';
  }).join('');
}

function filterClientSalons(query) {
  renderClientSalonsGrid(query);
}

async function openClientSalon(id) {
  DB.selSvc = null;
  DB.staffBooking = false;
  DB.slotRequest = (DB.slotRequest || 0) + 1;
  const source = (window.REAL_SALONS?.length ? window.REAL_SALONS : (typeof SALONS !== 'undefined' ? SALONS : []));
  DB.activeSalon = source.find(s => s.id === id);
  const content = document.getElementById('client-content');
  if (!content) return;
  const salon = DB.activeSalon;
  if (!salon) { toast('Nie udalo sie otworzyc salonu'); return; }
  content.textContent = 'Wczytywanie usług…';
  await loadSalonCatalog(salon);
  const svcs = DB.services;

  content.innerHTML = `
    <div>
      <!-- Hero -->
      <div class="salon-hero">
        
        <button onclick="clientTab('discover')" style="position:absolute;top:16px;left:16px;background:rgba(253,251,248,.9);color:#2E1D14;border:none;border-radius:50%;width:38px;height:38px;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.15)">←</button>
        <div style="position:absolute;top:18px;right:16px;background:${salon.open?'rgba(45,184,122,.95)':'rgba(156,163,175,.95)'};color:white;font-size:11px;font-weight:600;padding:5px 13px;border-radius:20px;letter-spacing:.02em">${salon.open == null ? 'Sprawdź godziny' : (salon.open?'Otwarte teraz':'Zamknięte')}</div>
        <div style="position:relative;z-index:2">
          <div style="font-family:-apple-system,Inter,sans-serif;font-size:30px;font-weight:600;color:#FFFFFF;letter-spacing:-.5px;line-height:1.1;text-shadow:0 2px 12px rgba(0,0,0,.2)">${salon.name}</div>
          <div style="font-size:13.5px;color:rgba(253,251,248,.85);margin-top:6px">📍 ${salon.addr}</div>
        </div>
      </div>

      <!-- Akcje -->
      <div style="background:white;padding:16px;border-bottom:1px solid var(--bd);display:flex;gap:10px">
        <button onclick="contactSalon()" style="flex:1;padding:11px;border:1.5px solid var(--bd);border-radius:100px;background:white;font-size:13px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif;transition:all .15s" onmouseover="this.style.borderColor='#BC9373'" onmouseout="this.style.borderColor='var(--bd)'">📞 Zadzwoń</button>
        <button onclick="openSalonMap()" style="flex:1;padding:11px;border:1.5px solid var(--bd);border-radius:100px;background:white;font-size:13px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif;transition:all .15s" onmouseover="this.style.borderColor='#BC9373'" onmouseout="this.style.borderColor='var(--bd)'">🗺️ Mapa</button>
        <button onclick="toast('Opinie...')" style="flex:1;padding:11px;border:1.5px solid var(--bd);border-radius:100px;background:white;font-size:13px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif;transition:all .15s" onmouseover="this.style.borderColor='#BC9373'" onmouseout="this.style.borderColor='var(--bd)'">⭐ ${salon.rating}</button>
      </div>

      <!-- Usługi -->
      <div style="padding:20px 16px">
        <div style="font-family:-apple-system,Inter,sans-serif;font-size:20px;font-weight:600;margin-bottom:14px;letter-spacing:-.3px">Usługi</div>
        <div style="display:flex;flex-direction:column;gap:10px" id="client-svcs-list">
          ${svcs.map(s => `
            <div onclick="startBooking(${JSON.stringify(s).replace(/"/g,'&quot;')})" 
              style="background:white;border:1px solid var(--bd);border-radius:16px;padding:16px 18px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;transition:all .18s;box-shadow:0 1px 3px rgba(82,47,28,.03)"
              onmouseover="this.style.borderColor='#BC9373';this.style.transform='translateY(-2px)';this.style.boxShadow='0 8px 20px -8px rgba(82,47,28,.18)'"
              onmouseout="this.style.borderColor='var(--bd)';this.style.transform='';this.style.boxShadow='0 1px 3px rgba(82,47,28,.03)'">
              <div style="display:flex;align-items:center;gap:14px">
                <span style="width:44px;height:44px;border-radius:12px;background:#E3C6A8;display:flex;align-items:center;justify-content:center;font-size:22px">${s.icon||'💅'}</span>
                <div>
                  <div style="font-size:14.5px;font-weight:600;color:var(--t)">${s.name}</div>
                  <div style="font-size:12.5px;color:var(--t2);margin-top:2px">⏱ ${s.dur}</div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:10px">
                <span style="font-family:-apple-system,Inter,sans-serif;font-size:17px;font-weight:600;color:#522F1C">${s.price}</span>
                <span style="font-size:18px;color:var(--t3)">›</span>
              </div>
            </div>`).join('')}
        </div>
      </div>

      <!-- Zarezerwuj CTA -->
      <div style="padding:0 16px 16px;display:flex;gap:10px">
        <button onclick="openSalonChat()" style="flex:none;width:54px;background:white;color:#522F1C;border:1.5px solid var(--bd);border-radius:14px;padding:15px 0;font-size:20px;cursor:pointer;font-family:Inter,sans-serif;transition:all .15s" onmouseover="this.style.borderColor='#BC9373'" onmouseout="this.style.borderColor='var(--bd)'" title="Napisz do salonu">💬</button>
        <button onclick="startBooking(null)" style="flex:1;background:var(--grad);color:white;border:none;border-radius:14px;padding:15px;font-size:15px;font-weight:700;cursor:pointer;font-family:Inter,sans-serif">
          Zarezerwuj wizytę →
        </button>
      </div>
    </div>`;
}

// Otwórz czat z AKTUALNIE otwartym salonem
function openSalonChat() {
  const salon = DB.activeSalon;
  if (!salon) { toast('Najpierw otwórz salon'); return; }
  DB.chatSalon = { id: salon.supabase_id || salon.id, name: salon.name };
  openClientChatRoom();
}


async function startBooking(svc) {
  if (!svc) return showSalonServiceSelection();
  if (!currentUser) {
    showScreen('s-login');
    const clientButton = document.querySelector('.login-tab:last-child');
    if (clientButton) setLoginTab('client', clientButton);
    toast('Zaloguj się, aby zarezerwować wizytę. Po logowaniu wrócisz do salonu.');
    return;
  }
  DB.bookWeekOffset = 0;
  DB.selDate = null; DB.selTime = null; DB.selEmp = null;
  DB.selSvc = { ...svc };
  DB.staffBooking = true;
  DB.assignedEmployee = null;
  DB.staffChosen = false;
  DB.bookingStaff = [];
  DB.bookingSlots = [];
  DB.staffError = '';
  DB.staffLoading = true;
  const service = DB.selSvc;
  const salon = DB.activeSalon;
  renderClientBooking();
  try {
    const staff = await sb._req('POST', 'rpc/booking_staff', { body: {
      p_salon: salon.supabase_id || salon.id, p_service: service.id
    } });
    if (DB.selSvc !== service || DB.activeSalon !== salon) return;
    DB.bookingStaff = staff || [];
  } catch (error) {
    if (DB.selSvc !== service || DB.activeSalon !== salon) return;
    DB.staffError = 'Nie udało się pobrać zespołu. Spróbuj ponownie lub skontaktuj się z salonem.';
  } finally {
    if (DB.selSvc === service && DB.activeSalon === salon && activeClientTab === 'discover') {
      DB.staffLoading = false;
      renderClientBooking();
    }
  }
}

function selectBookingEmployee(id) {
  if (id && !DB.bookingStaff.some(person => person.id === id)) return;
  DB.selEmp = id || null;
  DB.assignedEmployee = null;
  DB.staffChosen = true;
  DB.selDate = null;
  DB.selTime = null;
  DB.bookingSlots = [];
  renderClientBooking();
}

async function selectBookingDate(date) {
  DB.selDate = date;
  DB.selTime = null;
  DB.assignedEmployee = null;
  DB.bookingSlots = [];
  DB.slotsError = '';
  DB.slotsLoading = true;
  const request = DB.slotRequest = (DB.slotRequest || 0) + 1;
  const service = DB.selSvc;
  const salon = DB.activeSalon;
  const employee = DB.selEmp;
  renderClientBooking();
  try {
    const slots = await sb._req('POST', 'rpc/booking_slots', { body: {
      p_salon: salon.supabase_id || salon.id, p_service: service.id,
      p_date: date, p_employee: employee
    } });
    if (DB.slotRequest !== request || DB.selSvc !== service || DB.selDate !== date || DB.selEmp !== employee) return;
    DB.bookingSlots = slots || [];
  } catch (error) {
    if (DB.slotRequest !== request || DB.selSvc !== service || DB.selDate !== date) return;
    DB.slotsError = 'Nie udało się sprawdzić terminów. Spróbuj ponownie.';
  } finally {
    if (DB.slotRequest === request && DB.selSvc === service && DB.selDate === date && activeClientTab === 'discover') {
      DB.slotsLoading = false;
      renderClientBooking();
    }
  }
}

function bookingEmployeeName() {
  const id = DB.assignedEmployee || DB.selEmp;
  return DB.bookingStaff?.find(person => person.id === id)?.name || 'Dowolny pracownik';
}

async function showSalonServiceSelection() {
  DB.selSvc = null; DB.selDate = null; DB.selTime = null; DB.selEmp = null;
  DB.assignedEmployee = null;
  DB.slotRequest = (DB.slotRequest || 0) + 1;
  DB.staffBooking = false;
  DB.bookWeekOffset = 0;
  if (!document.getElementById('client-svcs-list')) {
    await openClientSalon(DB.activeSalon.id);
  }
  document.getElementById('client-svcs-list')?.scrollIntoView({ block: 'start' });
}

function goBackClientBooking() {
  if (DB.selTime) {
    DB.selTime = null;
  } else if (DB.selDate) {
    DB.selDate = null;
    DB.selTime = null;
  } else if (DB.staffBooking && DB.staffChosen) {
    DB.staffChosen = false;
    DB.selEmp = null;
  } else {
    return showSalonServiceSelection();
  }
  DB.assignedEmployee = null;
  DB.slotRequest = (DB.slotRequest || 0) + 1;
  renderClientBooking();
  const content = document.getElementById('client-content');
  if (content) content.scrollTop = 0;
}

function renderClientBooking() {
  if (!DB.selSvc) return showSalonServiceSelection();
  const content = document.getElementById('client-content');
  const salon = DB.activeSalon;
  const svcs = DB.services || [];
  const step = DB.staffBooking && !DB.staffChosen ? 'employee' : (DB.selDate ? (DB.selTime ? 'summary' : 'time') : 'date');

  let html = `
    <div style="padding:16px">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">
        <button onclick="goBackClientBooking()" aria-label="Wróć do poprzedniego kroku" 
          style="background:var(--sand);border:none;border-radius:50%;width:44px;height:44px;font-size:16px;cursor:pointer">←</button>
        <div>
          <div style="font-size:16px;font-weight:700">${salon.name}</div>
          <div style="font-size:12px;color:var(--t2)">Rezerwacja</div>
        </div>
      </div>`;

  if (step === 'employee') {
    const escape = TermifyCore.escapeHTML;
    html += '<section class="booking-staff"><h2>Wybierz specjalistę</h2><p>' + escape(DB.selSvc.name) + '</p>';
    if (DB.staffLoading) html += '<p role="status">Wczytywanie zespołu…</p>';
    else if (DB.staffError) html += '<p role="alert">' + escape(DB.staffError) + '</p><button class="btn-full" onclick="startBooking(DB.selSvc)">Spróbuj ponownie</button>';
    else if (!DB.bookingStaff.length) html += '<p>Salon nie udostępnił jeszcze pracowników wykonujących tę usługę.</p><button class="btn-full" onclick="contactSalon()">Skontaktuj się z salonem</button>';
    else {
      html += '<button class="booking-person" onclick="selectBookingEmployee(null)"><span class="booking-person-avatar">✦</span><span><strong>Dowolny pracownik</strong><small>Pokaż wszystkie dostępne terminy</small></span><span aria-hidden="true">›</span></button>';
      html += DB.bookingStaff.map(person => '<button class="booking-person" data-employee="' + escape(person.id) + '" onclick="selectBookingEmployee(this.dataset.employee)"><span class="booking-person-avatar">' + escape(initials(person.name)) + '</span><span><strong>' + escape(person.name) + '</strong><small>' + escape(DB.selSvc.name) + '</small></span><span aria-hidden="true">›</span></button>').join('');
    }
    html += '</section>';
  } else if (step === 'date') {
    const today = new Date(); today.setHours(0,0,0,0);
    const maxDate = new Date(today); maxDate.setMonth(maxDate.getMonth() + 3); // limit 3 miesiace
    DB.bookWeekOffset = DB.bookWeekOffset || 0;

    // Poczatek wyswietlanego tygodnia (przesuniety o offset)
    const weekStart = new Date(today); weekStart.setDate(weekStart.getDate() + DB.bookWeekOffset * 7);
    const dates = Array.from({length:7}, (_,i) => {
      const d = new Date(weekStart); d.setDate(d.getDate()+i); return d;
    });
    const dayNames = ['Nd','Pon','Wt','Śr','Czw','Pt','Sob'];
    const monthNames = ['sty','lut','mar','kwi','maj','cze','lip','sie','wrz','paź','lis','gru'];

    // Czy mozna cofnac / isc dalej (w granicach dzis..3 miesiace)
    const canPrev = DB.bookWeekOffset > 0;
    const lastDayNextWeek = new Date(weekStart); lastDayNextWeek.setDate(lastDayNextWeek.getDate() + 7);
    const canNext = lastDayNextWeek <= maxDate;

    html += `
      <div style="background:var(--grad);border-radius:16px;padding:16px 18px;margin-bottom:16px;color:white;box-shadow:0 6px 20px rgba(82,47,28,.18)">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;opacity:.7;margin-bottom:4px">Rezerwujesz</div>
        <div style="font-family:-apple-system,Inter,sans-serif;font-size:18px;font-weight:600">${DB.selSvc.name}</div>
        <div style="font-size:12px;opacity:.8;margin-top:2px">${DB.selSvc.dur} · ${DB.selSvc.price}</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
        <div>
          <div style="font-family:-apple-system,Inter,sans-serif;font-size:19px;font-weight:600;color:var(--t)">Wybierz dzień</div>
          <div style="font-size:12px;color:var(--t2);margin-top:1px">${monthNames[weekStart.getMonth()]==monthNames[dates[6].getMonth()] ? weekStart.toLocaleDateString('pl-PL',{month:'long',year:'numeric'}) : monthNames[weekStart.getMonth()]+' / '+monthNames[dates[6].getMonth()]}</div>
        </div>
        <div style="display:flex;gap:8px">
          <button onclick="${canPrev?'DB.bookWeekOffset--;renderClientBooking()':''}" ${canPrev?'':'disabled'} style="width:38px;height:38px;border-radius:50%;border:1.5px solid var(--bd);background:white;cursor:${canPrev?'pointer':'not-allowed'};opacity:${canPrev?1:.3};font-size:15px;color:var(--rose);box-shadow:0 2px 6px rgba(82,47,28,.06);transition:all .15s" ${canPrev?"onmouseover=\"this.style.background='var(--blush)'\" onmouseout=\"this.style.background='white'\"":''}>‹</button>
          <button onclick="${canNext?'DB.bookWeekOffset++;renderClientBooking()':''}" ${canNext?'':'disabled'} style="width:38px;height:38px;border-radius:50%;border:1.5px solid var(--bd);background:white;cursor:${canNext?'pointer':'not-allowed'};opacity:${canNext?1:.3};font-size:15px;color:var(--rose);box-shadow:0 2px 6px rgba(82,47,28,.06);transition:all .15s" ${canNext?"onmouseover=\"this.style.background='var(--blush)'\" onmouseout=\"this.style.background='white'\"":''}>›</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:7px">
        ${dates.map(d => {
          const ds = TermifyCore.dateKey(d);
          const isToday = ds === TermifyCore.dateKey();
          const isPast = d < today;
          const isTooFar = d > maxDate;
          const disabled = isPast || isTooFar;
          if (disabled) {
            return `<div style="text-align:center;padding:12px 4px;border-radius:14px;opacity:.25">
              <div style="font-size:10px;color:var(--t3);margin-bottom:3px">${dayNames[d.getDay()]}</div>
              <div style="font-size:16px;font-weight:700;color:var(--t3)">${d.getDate()}</div>
            </div>`;
          }
          const isSel = ds === DB.selDate;
          return `<div onclick="selectBookingDate('${ds}')"
            style="text-align:center;padding:12px 4px;border-radius:14px;cursor:pointer;transition:all .15s;
            ${isSel
              ? 'background:var(--grad);box-shadow:0 6px 16px rgba(82,47,28,.25);transform:translateY(-1px)'
              : isToday
                ? 'background:var(--blush);border:1.5px solid var(--blush2)'
                : 'background:white;border:1.5px solid var(--bd)'}"
            ${!isSel?"onmouseover=\"this.style.borderColor='var(--blush2)';this.style.background='var(--sand)'\" onmouseout=\"this.style.borderColor='"+(isToday?'var(--blush2)':'var(--bd)')+"';this.style.background='"+(isToday?'var(--blush)':'white')+"'\"":''}>
            <div style="font-size:10px;margin-bottom:3px;color:${isSel?'rgba(255,255,255,.75)':'var(--t2)'}">${dayNames[d.getDay()]}</div>
            <div style="font-size:16px;font-weight:700;color:${isSel?'white':isToday?'var(--rose)':'var(--t)'}">${d.getDate()}</div>
          </div>`;
        }).join('')}
      </div>
      <div style="font-size:11px;color:var(--t2);text-align:center;margin-top:14px;display:flex;align-items:center;justify-content:center;gap:5px">
        <span style="opacity:.6">📅</span> Rezerwacje możliwe do 3 miesięcy do przodu
      </div>`;

  } else if (step === 'time') {
    const hours = [...new Set((DB.bookingSlots || []).map(slot => slot.time))];
    const taken = [];
    html += `
      <div style="background:white;border-radius:12px;padding:14px;margin-bottom:12px;border:1px solid var(--bd)">
        <div style="font-size:13px;font-weight:600;color:var(--rose)">📌 ${DB.selSvc.name} · 📅 ${DB.selDate}</div>
      </div>
      <div style="font-size:14px;font-weight:600;margin-bottom:12px">Wybierz godzinę</div>
      <p class="account-note">${TermifyCore.escapeHTML(bookingEmployeeName())}</p>
      ${DB.slotsLoading ? '<p role="status">Sprawdzanie dostępności…</p>' : ''}
      ${DB.slotsError ? '<p role="alert">' + TermifyCore.escapeHTML(DB.slotsError) + '</p><button class="btn-full" onclick="selectBookingDate(DB.selDate)">Spróbuj ponownie</button>' : ''}
      ${!DB.slotsLoading && !DB.slotsError && !hours.length ? '<p class="account-note">Brak wolnych terminów w tym dniu. Wybierz inny dzień lub pracownika.</p><button class="btn-full" onclick="goBackClientBooking()">Zmień dzień</button>' : ''}
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
        ${hours.map(h => {
          const isTaken = taken.includes(h);
          return `<div onclick="${isTaken?'':'selectMobileBookingTime(\''+h+'\')'}" 
            style="text-align:center;padding:14px;border-radius:10px;border:1.5px solid ${isTaken?'#F3F4F6':'var(--bd)'};background:${isTaken?'#F9FAFB':'white'};cursor:${isTaken?'default':'pointer'};color:${isTaken?'var(--t3)':'var(--t)'};font-size:14px;font-weight:600"
            ${!isTaken?'onmouseover="this.style.borderColor=\'var(--rose)\';this.style.background=\'var(--blush)\'" onmouseout="this.style.borderColor=\'var(--bd)\';this.style.background=\'white\'"':''}>
            ${isTaken?'<span style="text-decoration:line-through">'+h+'</span>':h}
          </div>`;
        }).join('')}
      </div>`;

  } else if (step === 'summary') {
    html += `
      <div style="background:white;border-radius:14px;border:1px solid var(--bd);overflow:hidden;margin-bottom:16px">
        <div style="background:var(--grad);padding:20px;color:white;text-align:center">
          <div style="font-size:13px;opacity:.8;margin-bottom:4px">Podsumowanie rezerwacji</div>
          <div style="font-size:22px;font-weight:800">${salon.name}</div>
        </div>
        <div style="padding:16px;display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--bd)">
            <span style="font-size:13px;color:var(--t2)">Usługa</span>
            <span style="font-size:14px;font-weight:600">${DB.selSvc.name}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--bd)">
            <span style="font-size:13px;color:var(--t2)">Data</span>
            <span style="font-size:14px;font-weight:600">${DB.selDate}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--bd)">
            <span style="font-size:13px;color:var(--t2)">Godzina</span>
            <span style="font-size:14px;font-weight:600">${DB.selTime}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0">
            <span style="font-size:13px;color:var(--t2)">Cena</span>
            <span style="font-size:16px;font-weight:700;color:var(--rose)">${DB.selSvc.price}</span>
          </div>
        </div>
      </div>
      <p class="account-note">Pracownik: ${TermifyCore.escapeHTML(bookingEmployeeName())}</p>
      <div style="padding:0 16px;display:flex;flex-direction:column;gap:10px;margin-bottom:8px">
        <input type="text" id="booking-name" placeholder="Twoje imię i nazwisko" style="width:100%;padding:13px 14px;border:1.5px solid var(--bd);border-radius:12px;font-size:14px;font-family:Inter,sans-serif;box-sizing:border-box">
        <input type="tel" id="booking-phone" placeholder="Twój numer telefonu" style="width:100%;padding:13px 14px;border:1.5px solid var(--bd);border-radius:12px;font-size:14px;font-family:Inter,sans-serif;box-sizing:border-box">
      </div>
      <button onclick="submitBookingRequest()" style="width:100%;background:var(--grad);color:white;border:none;border-radius:12px;padding:16px;font-size:15px;font-weight:700;cursor:pointer;font-family:Inter,sans-serif">
        Wyślij prośbę o rezerwację ✓
      </button>
      <p style="font-size:12px;color:var(--t2);text-align:center;margin-top:10px">Salon potwierdzi Twoją rezerwację wiadomością</p>`;
  }

  html += '</div>';
  content.innerHTML = html;
}

function renderClientVisits(el) {
  const upcoming = DB.appointments.filter(a => a.date >= TermifyCore.dateKey()).slice(0,5);
  const past = DB.appointments.filter(a => a.date < TermifyCore.dateKey()).slice(0,5);
  const pending = DB.pending.filter(p => ['pending', 'awaiting_deposit'].includes(p.status)).slice(0,3);

  el.innerHTML = `
    <div style="padding:16px">
      <div style="font-size:20px;font-weight:800;margin-bottom:16px">Moje wizyty</div>

      ${pending.length ? `
        <div style="font-size:13px;font-weight:700;color:var(--am);margin-bottom:8px">⏳ Oczekujące na potwierdzenie</div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:20px">
          ${pending.map(p => `
            <div style="background:#FEF3C7;border:1.5px solid #F59E0B;border-radius:12px;padding:14px 16px">
              <div style="font-size:14px;font-weight:700">${p.svc}</div>
              <div style="font-size:12px;color:var(--t2);margin-top:4px">📅 ${p.date} · 🕐 ${p.time}</div>
              <div style="font-size:11px;color:#D97706;margin-top:6px;font-weight:600">Czeka na akceptację salonu</div>
            </div>`).join('')}
        </div>` : ''}

      ${upcoming.length ? `
        <div style="font-size:13px;font-weight:700;color:var(--t);margin-bottom:8px">Nadchodzące</div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:20px">
          ${upcoming.map(a => {
            const c = getClient(a.cid);
            return `<div style="background:white;border:1.5px solid var(--bd);border-radius:12px;padding:14px 16px;display:flex;align-items:center;gap:12px">
              <div style="width:44px;height:44px;border-radius:10px;background:var(--grad);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0">💅</div>
              <div style="flex:1">
                <div style="font-size:14px;font-weight:700">${a.svc}</div>
                <div style="font-size:12px;color:var(--t2);margin-top:3px">📅 ${a.date} · 🕐 ${a.time}</div>
              </div>
              <span style="background:var(--blush);color:var(--rose);font-size:11px;font-weight:700;padding:4px 10px;border-radius:20px">Potwierdzona</span>
            </div>`;
          }).join('')}
        </div>` : `
        <div style="text-align:center;padding:40px 20px">
          <div style="font-size:48px;margin-bottom:12px">📅</div>
          <div style="font-size:16px;font-weight:700;margin-bottom:8px">Brak nadchodzących wizyt</div>
          <div style="font-size:13px;color:var(--t2);margin-bottom:20px">Zarezerwuj swoją pierwszą wizytę!</div>
          <button onclick="clientTab('discover')" style="background:var(--grad);color:white;border:none;border-radius:12px;padding:12px 24px;font-size:14px;font-weight:700;cursor:pointer;font-family:Inter,sans-serif">Odkryj salony →</button>
        </div>`}

      ${past.length ? `
        <div style="font-size:13px;font-weight:700;color:var(--t2);margin-bottom:8px">Historia</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          ${past.map(a => `
            <div style="background:white;border:1px solid var(--bd);border-radius:12px;padding:14px 16px;display:flex;align-items:center;gap:12px;opacity:.8">
              <div style="width:44px;height:44px;border-radius:10px;background:var(--sand);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0">💅</div>
              <div style="flex:1">
                <div style="font-size:14px;font-weight:600">${a.svc}</div>
                <div style="font-size:12px;color:var(--t2);margin-top:3px">📅 ${a.date}</div>
              </div>
              <button onclick="toast('Dziękujemy za ocenę!')" style="background:var(--sand);border:1px solid var(--bd);border-radius:8px;padding:6px 12px;font-size:11px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif;color:var(--t)">Oceń ⭐</button>
            </div>`).join('')}
        </div>` : ''}
    </div>`;
}

function renderClientChat(el) {
  el.innerHTML = `
    <div style="padding:16px">
      <div style="font-size:20px;font-weight:800;margin-bottom:16px">Wiadomości</div>
      <div id="client-chat-threads" style="display:flex;flex-direction:column;gap:8px"></div>
    </div>`;
  renderClientChatThreads();
}

async function renderClientChatThreads() {
  const el = document.getElementById('client-chat-threads');
  if (!el) return;
  const uid = currentUser?.id;
  if (!uid) { el.innerHTML = '<div style="color:var(--t2);font-size:13px;text-align:center;padding:20px">Zaloguj się, aby pisać do salonów.</div>'; return; }

  el.innerHTML = '<div style="color:var(--t2);font-size:13px;text-align:center;padding:12px">Ładowanie...</div>';
  let msgs = [];
  try {
    msgs = await sb.get('messages', `client_id=eq.${uid}&order=created_at.desc`);
  } catch(e) { console.warn(e.message); }

  // Zgrupuj po salon_id — ostatnia wiadomosc per salon
  const bySalon = {};
  msgs.forEach(m => { if (!bySalon[m.salon_id]) bySalon[m.salon_id] = m; });
  const salonIds = Object.keys(bySalon);

  // Podpowiedz AI (zawsze na dole)
  const aiHint = `<div style="background:var(--blush);border:1.5px dashed var(--rose);border-radius:14px;padding:16px;text-align:center;cursor:pointer;margin-top:8px" onclick="clientTab('discover')">
      <div style="font-size:13px;font-weight:600;color:var(--rose)">🤖 Napisz do dowolnego salonu</div>
      <div style="font-size:12px;color:var(--t2);margin-top:4px">Wejdź w salon i kliknij 💬 — asystent odpowie</div>
    </div>`;

  if (!salonIds.length) {
    el.innerHTML = '<div style="color:var(--t2);font-size:13px;text-align:center;padding:20px 0">Brak rozmów. Wejdź w salon i napisz wiadomość.</div>' + aiHint;
    return;
  }

  // Nazwy salonow (z REAL_SALONS jesli sa)
  const salonName = (id) => {
    const s = (window.REAL_SALONS||[]).find(x => (x.supabase_id||x.id) === id);
    return s ? s.name : 'Salon';
  };

  el.innerHTML = salonIds.map(sid => {
    const last = bySalon[sid];
    const name = salonName(sid);
    const initials = name.trim().slice(0,2).toUpperCase();
    return `<div onclick="openChatWithSalon('${sid}','${name.replace(/'/g,"")}')" style="background:white;border:1.5px solid var(--bd);border-radius:14px;padding:14px 16px;display:flex;align-items:center;gap:12px;cursor:pointer"
      onmouseover="this.style.borderColor='#BC9373'" onmouseout="this.style.borderColor='var(--bd)'">
      <div style="width:48px;height:48px;border-radius:50%;background:var(--grad);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;color:white;flex-shrink:0">${initials}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:14px;font-weight:700">${name}</div>
        <div style="font-size:12px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${(last.content||'').slice(0,50)}</div>
      </div>
    </div>`;
  }).join('') + aiHint;
}

// Otworz rozmowe z salonem po id (z listy rozmow)
function openChatWithSalon(salonId, salonName) {
  DB.chatSalon = { id: salonId, name: salonName };
  openClientChatRoom();
}

async function openClientChatRoom() {
  const content = document.getElementById('client-content');
  const salon = DB.chatSalon;
  if (!salon) { toast('Wybierz salon do rozmowy'); renderClientChat(content); return; }
  const initials = (salon.name||'?').trim().slice(0,2).toUpperCase();

  // Wczytaj historię rozmowy z bazy (moje wiadomosci + salonu + AI dla tego salonu)
  let history = [];
  try {
    const uid = currentUser?.id;
    if (uid) {
      history = await sb.get('messages', `salon_id=eq.${salon.id}&client_id=eq.${uid}&order=created_at.asc`);
    }
  } catch(e) { console.warn('chat history', e.message); }
  DB.chatHistory = history;

  content.innerHTML = `
    <div style="display:flex;flex-direction:column;height:calc(100vh - 126px)">
      <div style="padding:14px 16px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:12px;background:white;flex-shrink:0">
        <button onclick="clientTab('chat')" style="background:var(--sand);border:none;border-radius:50%;width:34px;height:34px;font-size:16px;cursor:pointer">←</button>
        <div style="width:38px;height:38px;border-radius:50%;background:var(--grad);display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:white">${initials}</div>
        <div><div style="font-size:14px;font-weight:700">${salon.name}</div><div style="font-size:11px;color:var(--gr)">● Odpowiada automatycznie</div></div>
      </div>
      <div id="client-chat-msgs-view" style="flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px">
        ${history.length ? history.map(m => renderChatBubble(m.direction, m.content, m.created_at)).join('') 
          : '<div style="text-align:center;color:var(--t2);font-size:13px;margin-top:20px">Napisz pierwszą wiadomość — asystent salonu odpowie od razu.</div>'}
      </div>
      <div style="padding:12px 16px;border-top:1px solid var(--bd);display:flex;gap:10px;background:white;flex-shrink:0">
        <input id="client-room-input" type="text" placeholder="Napisz wiadomość..."
          style="flex:1;border:1.5px solid var(--bd);border-radius:22px;padding:10px 16px;font-size:13px;font-family:Inter,sans-serif;color:var(--t);background:var(--sand);outline:none"
          onkeydown="if(event.key==='Enter')sendClientMsg()">
        <button onclick="sendClientMsg()" style="background:var(--grad);color:white;border:none;border-radius:50%;width:44px;height:44px;font-size:18px;cursor:pointer;flex-shrink:0">➤</button>
      </div>
    </div>`;

  setTimeout(() => {
    const msgs = document.getElementById('client-chat-msgs-view');
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }, 50);
}

// Dymek wiadomosci: 'client' = po prawej, 'ai'/'salon' = po lewej
function renderChatBubble(direction, text, ts) {
  const mine = direction === 'client';
  const time = ts ? new Date(ts).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}) : 'teraz';
  return `<div style="display:flex;justify-content:${mine?'flex-end':'flex-start'}">
    <div style="max-width:75%;background:${mine?'var(--rose)':'white'};color:${mine?'white':'var(--t)'};padding:10px 14px;border-radius:${mine?'14px 4px 14px 14px':'4px 14px 14px 14px'};font-size:13px;line-height:1.4;border:${mine?'none':'1px solid var(--bd)'}">
      ${(text||'').replace(/</g,'&lt;')}
      <div style="font-size:10px;opacity:.6;margin-top:4px;text-align:right">${time}</div>
    </div>
  </div>`;
}

async function sendClientMsg() {
  const inp = document.getElementById('client-room-input');
  const text = inp?.value.trim();
  if (!text) return;
  const salon = DB.chatSalon;
  const uid = currentUser?.id;
  if (!salon || !uid) { toast('Zaloguj się, aby pisać do salonu'); return; }
  inp.value = '';

  // Pokaz od razu moja wiadomosc
  const view = document.getElementById('client-chat-msgs-view');
  if (view) {
    if (view.querySelector('div[style*="text-align:center"]')) view.innerHTML = '';
    view.insertAdjacentHTML('beforeend', renderChatBubble('client', text, null));
    view.scrollTop = view.scrollHeight;
  }

  // Zapisz moja wiadomosc do bazy
  try {
    await sb.post('messages', { salon_id: salon.id, client_id: uid, direction: 'client', content: text });
  } catch(e) { console.warn('save msg', e.message); }

  // Wskaznik pisania
  if (view) {
    view.insertAdjacentHTML('beforeend', '<div id="client-typing" style="display:flex;justify-content:flex-start"><div style="background:white;border:1px solid var(--bd);padding:10px 14px;border-radius:4px 14px 14px 14px"><div class="ai-dots"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div></div></div></div>');
    view.scrollTop = view.scrollHeight;
  }

  // Zbuduj historie rozmowy dla AI (z tego co mamy w widoku + baza)
  const convo = (DB.chatHistory||[]).map(m => ({ role: m.direction==='client'?'user':'assistant', content: m.content }));
  convo.push({ role: 'user', content: text });

  // Wywolaj backend AI (tryb salonowy)
  try {
    const res = await TermifyCore.fetchWithTimeout('/ai.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        salon_chat: true,
        salon_id: salon.id,
        client_id: uid,
        client_name: currentUser?.user_metadata?.full_name || localStorage.getItem('termify_name') || 'Klient',
        client_phone: currentUser?.phone || localStorage.getItem('termify_phone') || '',
        messages: convo
      })
    });
    const data = await res.json();
    const reply = data.reply || 'Dziękuję za wiadomość!';
    document.getElementById('client-typing')?.remove();
    if (view) {
      view.insertAdjacentHTML('beforeend', renderChatBubble('ai', reply, null));
      view.scrollTop = view.scrollHeight;
    }
    // Zaktualizuj lokalna historie
    DB.chatHistory = DB.chatHistory || [];
    DB.chatHistory.push({direction:'client', content:text});
    DB.chatHistory.push({direction:'ai', content:reply});
    if (reply.includes('REZERWACJA:')) toast('Prośba o rezerwację wysłana! ✅');
  } catch(e) {
    document.getElementById('client-typing')?.remove();
    if (view) view.insertAdjacentHTML('beforeend', renderChatBubble('ai', 'Przepraszam, chwilowy problem. Spróbuj ponownie.', null));
  }
}




function clientPhotoKey() {
  return currentUser?.id ? 'termify_avatar_' + currentUser.id : null;
}

function readClientPhoto() {
  const key = clientPhotoKey();
  if (!key) return '';
  try {
    const photo = localStorage.getItem(key) || '';
    return photo.length <= 120000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) ? photo : '';
  } catch (_) { return ''; }
}

function clientAvatarHTML(name, photo = readClientPhoto()) {
  return photo ? '<img class="profile-photo" src="' + TermifyCore.escapeHTML(photo) + '" alt="">' :
    TermifyCore.escapeHTML(initials(name));
}

async function prepareClientPhoto(input) {
  const file = input.files?.[0];
  const form = document.getElementById('account-edit-form');
  if (!file || !form) return;
  const status = document.getElementById('account-photo-status');
  const save = form.querySelector('button[type="submit"]');
  const epoch = sessionEpoch;
  const version = String(Number(form.dataset.photoVersion || 0) + 1);
  form.dataset.photoVersion = version;
  form.dataset.photoBusy = 'true';
  save.disabled = true;
  let url;
  try {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('Wybierz zdjęcie JPG, PNG lub HEIC.');
    if (file.size > 20 * 1024 * 1024) throw new Error('Wybierz zdjęcie mniejsze niż 20 MB.');
    status.textContent = 'Przygotowywanie zdjęcia…';
    url = URL.createObjectURL(file);
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context || !photo.naturalWidth || !photo.naturalHeight) throw new Error('Nie można odczytać zdjęcia.');
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    context.fillStyle = '#f5efe8';
    context.fillRect(0, 0, 256, 256);
    context.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    let data = canvas.toDataURL('image/jpeg', 0.8);
    if (data.length > 120000) data = canvas.toDataURL('image/jpeg', 0.5);
    if (data.length > 120000) throw new Error('Nie można przygotować zdjęcia. Wybierz inne.');
    if (epoch !== sessionEpoch || !form.isConnected || form.dataset.photoVersion !== version) return;
    form.dataset.pendingPhoto = data;
    document.getElementById('account-photo-preview').innerHTML = clientAvatarHTML('', data);
    status.textContent = 'Podgląd gotowy. Naciśnij „Zapisz zmiany”.';
  } catch (error) {
    if (form.isConnected && epoch === sessionEpoch && form.dataset.photoVersion === version)
      status.textContent = error.message || 'Nie można odczytać zdjęcia. Wybierz JPG lub PNG.';
  } finally {
    if (url) URL.revokeObjectURL(url);
    input.value = '';
    if (form.dataset.photoVersion === version) {
      form.dataset.photoBusy = 'false';
      save.disabled = false;
    }
  }
}

function removeClientPhoto() {
  const form = document.getElementById('account-edit-form');
  if (!form) return;
  form.dataset.photoVersion = String(Number(form.dataset.photoVersion || 0) + 1);
  form.dataset.photoBusy = 'false';
  form.dataset.pendingPhoto = '';
  form.querySelector('button[type="submit"]').disabled = false;
  document.getElementById('account-photo-preview').innerHTML = clientAvatarHTML(document.getElementById('account-name').value, '');
  document.getElementById('account-photo-status').textContent = 'Zdjęcie zostanie usunięte po zapisaniu zmian.';
}

function clientAccountShell(section, title) {
  const host = document.getElementById('client-content');
  if (!host) return null;
  host.innerHTML = '<section class="account-page"><button class="reg-back" onclick="clientTab(\'profile\')">← Profil</button><h1>' +
    TermifyCore.escapeHTML(title) + '</h1><div id="account-detail" data-section="' + section + '"></div></section>';
  host.scrollTop = 0;
  return document.getElementById('account-detail');
}

async function openClientAccount(section) {
  const titles = { edit: 'Edytuj profil', notifications: 'Powiadomienia', loyalty: 'Program lojalnościowy' };
  if (!titles[section]) return;
  const panel = clientAccountShell(section, titles[section]);
  if (!panel) return;
  const user = currentUser;
  const epoch = sessionEpoch;
  if (!user?.id) { panel.textContent = 'Zaloguj się ponownie, aby otworzyć swoje konto.'; return; }
  const esc = TermifyCore.escapeHTML;
  if (section === 'edit') {
    panel.innerHTML = '<form id="account-edit-form" class="account-card">' +
      '<div class="photo-editor"><div class="profile-avatar" id="account-photo-preview">' + clientAvatarHTML(user.user_metadata?.full_name || '') + '</div>' +
      '<div class="photo-actions"><label class="photo-choose" for="account-photo-file">Wybierz zdjęcie</label><input class="photo-file" id="account-photo-file" type="file" accept="image/*" onchange="prepareClientPhoto(this)">' +
      '<button class="photo-remove" type="button" onclick="removeClientPhoto()">Usuń zdjęcie</button></div>' +
      '<p class="account-note">Zdjęcie jest zapisywane na tym iPhonie.</p><p id="account-photo-status" role="status"></p></div>' +
      '<div class="field"><label for="account-name">Imię i nazwisko</label><input id="account-name" autocomplete="name" required maxlength="100"></div>' +
      '<div class="field"><label for="account-phone">Telefon</label><input id="account-phone" type="tel" autocomplete="tel"></div>' +
      '<div class="field"><label for="account-email">Email konta</label><input id="account-email" type="email" readonly></div>' +
      '<p class="account-note">Zmiana danych nie zmienia wcześniejszych rezerwacji.</p>' +
      '<p id="account-save-status" role="status"></p><button class="btn-full" type="submit">Zapisz zmiany</button></form>';
    document.getElementById('account-name').value = user.user_metadata?.full_name || localStorage.getItem('termify_name') || '';
    document.getElementById('account-phone').value = user.user_metadata?.phone || user.phone || '';
    document.getElementById('account-email').value = user.email || '';
    document.getElementById('account-edit-form').addEventListener('submit', event => {
      event.preventDefault();
      saveClientAccount();
    });
    return;
  }
  panel.innerHTML = '<p role="status">Wczytywanie…</p>';
  try {
    if (section === 'notifications') {
      const messages = await sb.get('messages', 'client_id=eq.' + encodeURIComponent(user.id) +
        '&direction=neq.client&order=created_at.desc&limit=50');
      if (epoch !== sessionEpoch || !panel.isConnected) return;
      panel.innerHTML = '<p class="account-note">Ostatnie wiadomości od salonów i ich asystentów. Otwórz wiadomość, aby przejść do rozmowy.</p>' +
        (messages.length ? messages.map((message, index) => {
          const salon = (window.REAL_SALONS || []).find(s => String(s.supabase_id || s.id) === String(message.salon_id));
          const date = new Date(message.created_at);
          return '<button class="account-card account-message" data-message-index="' + index + '"><strong>' +
            esc(salon?.name || 'Salon') + '</strong><p>' + esc(message.content || '') +
            '</p><small>' + esc(Number.isNaN(date.getTime()) ? '' : date.toLocaleString()) + '</small></button>';
        }).join('') : '<div class="account-card"><h2>Brak powiadomień</h2><p>Tutaj pojawią się wiadomości od salonów.</p></div>');
      panel.querySelectorAll('[data-message-index]').forEach(button => button.addEventListener('click', () => {
        const message = messages[Number(button.dataset.messageIndex)];
        const salon = (window.REAL_SALONS || []).find(s => String(s.supabase_id || s.id) === String(message.salon_id));
        openChatWithSalon(message.salon_id, salon?.name || 'Salon');
      }));
    } else {
      // Only query records linked to the signed-in email; database RLS remains authoritative.
      if (!user.email) throw new Error('Na koncie brakuje adresu email potrzebnego do odnalezienia kart.');
      const cards = await sb.get('clients', 'email=eq.' + encodeURIComponent(user.email) + '&select=id,salon_id,visits');
      if (epoch !== sessionEpoch || !panel.isConnected) return;
      panel.innerHTML = '<p class="account-note">Wizyty zapisane przez salon na Twoim adresie email. Próg programu to 10 wizyt. Warunki i odbiór nagrody potwierdź w salonie.</p>' +
        (cards.length ? cards.map(card => {
          const count = Math.max(0, Math.floor(Number(card.visits) || 0));
          const salon = (window.REAL_SALONS || []).find(s => String(s.supabase_id || s.id) === String(card.salon_id));
          return '<div class="account-card"><h2>' + esc(salon?.name || 'Salon') + '</h2><p>' + count +
            ' zapisanych wizyt</p><progress max="10" value="' + Math.min(count, 10) +
            '" aria-label="Postęp do 10 wizyt"></progress><p>' +
            (count >= 10 ? 'Osiągnięto próg 10 wizyt. Zapytaj salon o nagrodę.' : 'Do progu programu: ' + (10 - count) + ' wizyt.') + '</p></div>';
        }).join('') : '<div class="account-card"><h2>Nie masz jeszcze kart</h2><p>Poproś swój salon o przypisanie wizyt do adresu email Twojego konta.</p></div>') +
        '<button class="btn-full" onclick="clientTab(\'chat\')">Napisz do salonu</button>';
    }
  } catch (error) {
    if (epoch !== sessionEpoch || !panel.isConnected) return;
    panel.innerHTML = '<div class="account-card" role="alert"><h2>Nie udało się wczytać danych</h2><p>Sprawdź połączenie i spróbuj ponownie.</p><button class="btn-full" id="account-retry">Spróbuj ponownie</button></div>';
    document.getElementById('account-retry').addEventListener('click', () => openClientAccount(section));
  }
}

async function saveClientAccount() {
  return TermifyCore.singleFlight('saveClientAccount', async () => {
    const user = currentUser;
    const epoch = sessionEpoch;
    const form = document.getElementById('account-edit-form');
    if (!user?.id || !form || form.dataset?.photoBusy === 'true') return;
    const status = document.getElementById('account-save-status');
    const button = form.querySelector('button[type="submit"]');
    try {
      const name = document.getElementById('account-name').value.trim();
      const rawPhone = document.getElementById('account-phone').value.trim();
      const phone = rawPhone ? TermifyCore.normalizePhone(rawPhone) : '';
      if (!name || name.length > 100) throw new Error('Podaj imię i nazwisko (do 100 znaków).');
      button.disabled = true;
      status.textContent = 'Zapisywanie…';
      const response = await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/user', {
        method: 'PUT',
        headers: { apikey: SUPABASE_ANON, Authorization: sb.h.Authorization, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { full_name: name, phone } })
      });
      if (!response.ok) throw new Error(response.status === 401 ? 'Sesja wygasła. Zaloguj się ponownie.' : 'Nie udało się zapisać danych. Spróbuj ponownie.');
      const saved = await response.json();
      if (epoch !== sessionEpoch || currentUser?.id !== user.id) return;
      if (saved.id !== user.id) throw new Error('Nie udało się potwierdzić zapisu profilu.');
      currentUser = saved;
      localStorage.setItem('termify_user', JSON.stringify(saved));
      localStorage.setItem('termify_name', saved.user_metadata?.full_name || name);
      localStorage.setItem('termify_phone', saved.user_metadata?.phone || '');
      const avatar = document.getElementById('client-av');
      if (avatar) avatar.textContent = initials(saved.user_metadata?.full_name || name);
      const greeting = document.getElementById('client-name-top');
      if (greeting) greeting.textContent = 'Cześć, ' + (saved.user_metadata?.full_name || name).split(' ')[0] + '!';
      if (form.dataset?.pendingPhoto !== undefined) {
        try {
          const key = clientPhotoKey();
          if (form.dataset.pendingPhoto) localStorage.setItem(key, form.dataset.pendingPhoto);
          else localStorage.removeItem(key);
          delete form.dataset.pendingPhoto;
        } catch (_) {
          status.textContent = 'Dane konta zapisane, ale zabrakło miejsca na zdjęcie. Spróbuj ponownie.';
          return;
        }
      }
      if (avatar) avatar.innerHTML = clientAvatarHTML(saved.user_metadata?.full_name || name);
      status.textContent = 'Zmiany zapisane.';
    } catch (error) {
      if (epoch === sessionEpoch && form.isConnected) status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

function renderClientProfile(el) {
  const name = localStorage.getItem('termify_name') || currentUser?.user_metadata?.full_name || 'Klient';
  const email = currentUser?.email || '';

  el.innerHTML = `
    <div class="profile-page">
      <header class="profile-identity">
        <button type="button" class="profile-avatar profile-avatar-button" onclick="openClientAccount('edit')" aria-label="Zmień zdjęcie profilowe">${clientAvatarHTML(name)}<span class="avatar-edit-badge" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg></span></button>
        <div class="profile-identity-copy"><h1>${TermifyCore.escapeHTML(name)}</h1><p>${TermifyCore.escapeHTML(email)}</p></div>
      </header>
      <h2 class="profile-section-title">Twoje konto</h2>
      <div class="profile-actions">
        <button type="button" class="account-menu-button" onclick="openClientAccount('edit')"><span class="account-menu-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg></span><span class="account-menu-copy"><strong>Edytuj profil</strong><small>Zdjęcie i dane osobowe</small></span><span class="account-menu-arrow" aria-hidden="true">›</span></button>
        <button type="button" class="account-menu-button" onclick="openClientAccount('notifications')"><span class="account-menu-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></span><span class="account-menu-copy"><strong>Powiadomienia</strong><small>Wiadomości od Twoich salonów</small></span><span class="account-menu-arrow" aria-hidden="true">›</span></button>
        <button type="button" class="account-menu-button" onclick="openClientAccount('loyalty')"><span class="account-menu-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="14" rx="3"/><path d="M3 12h18M12 7v14M12 7C3 7 6 0 10 3l2 4ZM12 7c9 0 6-7 2-4l-2 4Z"/></svg></span><span class="account-menu-copy"><strong>Program lojalnościowy</strong><small>Twoje wizyty i postępy</small></span><span class="account-menu-arrow" aria-hidden="true">›</span></button>
      </div>

      <button class="profile-logout" onclick="doLogout()">Wyloguj się</button>
    </div>`;
}



async function doLogout() {
  const authorization = sb.h.Authorization;
  clearSession();
  showScreen('s-login');
  try {
    await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/logout', {
      method: 'POST', headers: { apikey: SUPABASE_ANON, Authorization: authorization }
    });
  } catch (_) {
    toast('Wylogowano na tym urządzeniu. Brak połączenia uniemożliwił zakończenie sesji na serwerze.');
  }
}

function goToRegister() { showScreen('s-register'); }

async function doRegister() {
  const name = document.getElementById('reg-fn').value.trim();
  const salon = document.getElementById('reg-salon').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const pass = document.getElementById('reg-pass').value;

  if (!name || !salon || !email || !pass) { toast('Wypełnij wszystkie pola!'); return; }
  if (pass.length < 6) { toast('Hasło musi mieć min. 6 znaków!'); return; }

  const btn = document.querySelector('.btn-full[onclick="doRegister()"]');
  btn.textContent = 'Tworzenie konta...';
  btn.disabled = true;

  try {
    // 1. Utwórz konto w Supabase Auth
    const res = await TermifyCore.fetchWithTimeout(`${SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: { 'apikey': SUPABASE_ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pass })
    });
    const data = await res.json();

    if (res.ok && (data.user || data.id)) {
      const userId = data.user?.id || data.id;
      const token = data.session?.access_token || data.access_token;

      if (!token) {
        toast('Sprawdź email i potwierdź konto, następnie zaloguj się.');
        showScreen('s-login');
        return;
      }
      saveSession({ ...(data.session || data), user: data.user || data }, 'owner');
      if (token) {
        sb.h['Authorization'] = 'Bearer ' + token;
        localStorage.setItem('termify_token', token);
      }

      // 2. Utwórz salon w bazie
      const industryValue = selectedIndustry === 'other'
        ? (document.getElementById('industry-other-text')?.value.trim() || 'other')
        : selectedIndustry;

      const salonData = await sb.post('salons', {
        name: salon,
        industry: industryValue,
        owner_email: email
      });

      // 3. Utwórz profil
      if (salonData) {
        const fn = document.getElementById('reg-fn')?.value.trim() || '';
        const ln = document.getElementById('reg-ln')?.value.trim() || '';
        const phone = document.getElementById('reg-phone')?.value.trim() || '';
        const fullName = `${fn} ${ln}`.trim() || name;

        await sb.post('profiles', {
          id: userId,
          full_name: fullName,
          salon_id: salonData.id,
          role: 'owner',
          phone: phone || null,
        });

        // Zapisz lokalnie
        localStorage.setItem('termify_name', fullName);
        localStorage.setItem('termify_phone', phone);

        currentSalon = salonData;
        DB.salon_id = salonData.id;
        DB.industry = selectedIndustry || 'beauty';
        const salonNameEl = document.getElementById('sidebar-salon-name');
        if (salonNameEl) salonNameEl.textContent = salon;
      }

      toast(`Witaj! Skonfigurujmy Twój salon 🎉`);
      loginTab = 'owner';
      setTimeout(() => {
        const nameInput = document.getElementById('ob-salon-name');
        if (nameInput) nameInput.value = salon;
        showScreen('s-onboarding');
      }, 500);
    } else {
      const msg = data.msg || data.message || 'Błąd rejestracji';
      toast(msg.includes('already') ? 'Ten email jest już zajęty!' : msg);
      btn.textContent = 'Załóż konto — 14 dni za darmo';
      btn.disabled = false;
    }
  } catch(e) {
    toast('Błąd połączenia. Spróbuj ponownie.');
    btn.textContent = 'Załóż konto — 14 dni za darmo';
    btn.disabled = false;
  }
}

async function doRegisterClient() {
  const fn = document.getElementById('reg-client-fn').value.trim();
  const ln = document.getElementById('reg-client-ln').value.trim();
  const email = document.getElementById('reg-client-email').value.trim();
  const phone = document.getElementById('reg-client-phone').value.trim();
  const pass = document.getElementById('reg-client-pass').value;

  if (!fn || !email || !pass) { toast('Wypełnij wymagane pola!'); return; }
  if (pass.length < 6) { toast('Hasło musi mieć min. 6 znaków!'); return; }

  const btn = document.querySelector('#s-register-client .btn-full');
  btn.textContent = 'Tworzenie konta...';
  btn.disabled = true;

  try {
    const res = await TermifyCore.fetchWithTimeout(`${SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: { 'apikey': SUPABASE_ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pass, data: { full_name: `${fn} ${ln}`.trim(), phone, role: 'client' } })
    });
    const data = await res.json();

    if (res.ok && (data.user || data.id)) {
      const userId = data.user?.id || data.id;
      const token = data.session?.access_token || data.access_token;
      if (!token) {
        toast('Sprawdź email i potwierdź konto, następnie zaloguj się.');
        showScreen('s-login');
        return;
      }
      saveSession({ ...(data.session || data), user: data.user || data }, 'client');
      if (token) {
        sb.h['Authorization'] = 'Bearer ' + token;
        localStorage.setItem('termify_token', token);
        localStorage.setItem('termify_user', JSON.stringify(data.user));
        localStorage.setItem('termify_role', 'client');
        localStorage.setItem('termify_name', `${fn} ${ln}`.trim());
        localStorage.setItem('termify_phone', phone);
      }

      // Zapisz profil klienta w Supabase
      if (userId && token) {
        await sb.post('profiles', {
          id: userId,
          full_name: `${fn} ${ln}`.trim(),
          role: 'client',
          phone: phone || null,
          salon_id: null
        });
      }

      toast(`Witaj ${fn}! Konto założone 🎉`);
      loginTab = 'client';
      setTimeout(() => enterClientPanel(), 500);
    } else {
      const msg = data.msg || data.message || '';
      toast(msg.includes('already') ? 'Ten email jest już zajęty!' : 'Błąd rejestracji. Spróbuj ponownie.');
      btn.textContent = 'Zarejestruj się — to nic nie kosztuje';
      btn.disabled = false;
    }
  } catch(e) {
    toast('Błąd połączenia. Spróbuj ponownie.');
    btn.textContent = 'Zarejestruj się — to nic nie kosztuje';
    btn.disabled = false;
  }
}

let selectedIndustry = 'beauty';
function selectIndustry(el, type) {
  selectedIndustry = type;
  document.querySelectorAll('.industry-card').forEach(c => {
    c.classList.remove('selected');
    c.setAttribute('aria-pressed', String(c === el));
  });
  el.classList.add('selected');
  const otherWrap = document.getElementById('industry-other-wrap');
  if (otherWrap) otherWrap.style.display = type === 'other' ? 'block' : 'none';
}

// Przywróć sesję przy starcie
async function restoreSession() {
  try {
    const token = localStorage.getItem('termify_token');
    if (!token) {
      if (!(await checkSalonParam())) showScreen('s-login');
      return;
    }
    sb.h.Authorization = 'Bearer ' + token;
    let response = await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: SUPABASE_ANON, Authorization: sb.h.Authorization }
    });
    if (response.status === 401 && localStorage.getItem('termify_refresh_token')) {
      await refreshSession();
      response = await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/user', {
        headers: { apikey: SUPABASE_ANON, Authorization: sb.h.Authorization }
      });
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) clearSession();
      throw new Error('Nie udało się przywrócić sesji. Zaloguj się ponownie.');
    }
    currentUser = await response.json();
    if (await checkSalonParam()) return;
    if (localStorage.getItem('termify_role') === 'client') enterClientPanel();
    else await loadOwnerData();
  } catch (error) {
    showScreen('s-login');
    toast(error.message);
  }
}

function showScreen(id) {
  // Ukryj splash
  const splash = document.getElementById('s-splash');
  if (splash) splash.style.display = 'none';
  // Pokaż ekran
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.style.display = '';
  });
  const target = document.getElementById(id);
  if (target) {
    target.classList.add('active');
    window.webkit?.messageHandlers?.termifyReady?.postMessage('ready');
  }
}

// ─── OWNER NAVIGATION ───
const PANEL_TITLES = {
  dashboard: 'Strona glowna',
  pending: 'Rezerwacje do akceptacji',
  calendar: 'Kalendarz',
  chat: 'Wiadomosci',
  employees: 'Pracownicy',
  clients: 'Klienci',
  loyalty: 'Lojalnosc',
  sms: 'Przypomnienia SMS',
  revenue: 'Przychody',
  settings: 'Ustawienia',
};

function ownerNavMobile(panelId, el) {
  // Update mobile nav buttons
  document.querySelectorAll('.owner-mobile-nav-btn').forEach(b => b.classList.remove('active'));
  if (el) el.classList.add('active');
  // Call main nav
  ownerNav(panelId);
}

function ownerNav(panelId, el) {
  document.querySelectorAll('#s-owner .panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const panel = document.getElementById('panel-' + panelId);
  if (panel) panel.classList.add('active');

  if (el) el.classList.add('active');
  else {
    const navEl = document.querySelector('[data-panel="' + panelId + '"]');
    if (navEl) navEl.classList.add('active');
  }

  document.getElementById('owner-page-title').textContent = PANEL_TITLES[panelId] || panelId;

  // Panel-specific renders
  if (panelId === 'calendar') renderCalendar();
  if (panelId === 'employees') renderEmployees();
  if (panelId === 'clients') renderClients('');
  if (panelId === 'loyalty') renderLoyalty();
  if (panelId === 'sms') renderSMS();
  if (panelId === 'chat') renderChatThreads();
  if (panelId === 'revenue') initRevChart();

  // Topbar actions
  const tbr = document.getElementById('owner-topbar-actions');
  if (panelId === 'chat') {
    tbr.innerHTML = '';
  } else {
    tbr.innerHTML = '<button class="btn btn-ghost btn-sm" onclick="openModal(\'modal-client\')">Nowy klient</button><button class="btn btn-primary btn-sm" onclick="openModal(\'modal-appt\')">+ Nowa wizyta</button>';
  }
}

// ─── OWNER DASHBOARD ───
function initOwnerDashboard() {
  const todayAppts = DB.appointments.filter(a => a.date === today()).sort((a,b) => a.time.localeCompare(b.time));
  const pendingCount = DB.pending.filter(p => ['pending', 'awaiting_deposit'].includes(p.status)).length;

  // Aktualizuj stat cards
  const s = (id, val) => { const el = document.getElementById(id); if(el) el.textContent = val; };
  s('stat-today', todayAppts.length);
  s('stat-today-sub', todayAppts.length > 0 ? `${todayAppts.length} zaplanowanych` : '');
  s('stat-pending', pendingCount);
  s('stat-pending-sub', pendingCount > 0 ? 'wymaga uwagi' : 'brak oczekujących');
  s('stat-clients', DB.clients.length);
  s('stat-clients-sub', DB.clients.length > 0 ? `${DB.clients.length} w bazie` : 'dodaj pierwszego');

  // Pasek "rezerwacje czekaja" — tylko gdy sa prawdziwe pending
  const pendingList = DB.pending.filter(p => ['pending', 'awaiting_deposit'].includes(p.status));
  const alertBox = document.getElementById('dash-pending-alert');
  if (alertBox) {
    if (pendingList.length) {
      const names = pendingList.map(p => (p.client_name || p.name || '').split(' ')[0]).filter(Boolean).slice(0,2).join(' i ');
      const word = pendingList.length === 1 ? 'rezerwacja czeka' : 'rezerwacje czekaja';
      document.getElementById('dash-pending-title').textContent = `${pendingList.length} ${word} na akceptacje`;
      document.getElementById('dash-pending-sub').textContent = names ? `${names} chca sie zapisac` : '';
      alertBox.style.display = '';
    } else {
      alertBox.style.display = 'none';
    }
  }

  // Przychód — suma wizyt (demo cena 150 zł/wizyta)
  const monthAppts = DB.appointments.filter(a => a.date?.startsWith(today().slice(0,7)));
  const revenue = monthAppts.length * 150;
  s('stat-revenue', revenue > 0 ? `${revenue} zl` : '0 zl');
  s('stat-revenue-sub', revenue > 0 ? `${monthAppts.length} wizyt w mies.` : '');

  // Miniwykres tygodniowy
  const weekDays = ['Pon','Wt','Śr','Czw','Pt','Sob','Nd'];
  const monday = getMonday(0);
  const weekData = weekDays.map((day, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    const ds = TermifyCore.dateKey(d);
    return { day, count: DB.appointments.filter(a => a.date === ds).length, date: ds };
  });
  const maxCount = Math.max(...weekData.map(w => w.count), 1);

  const weekChart = document.getElementById('dash-week-chart');
  if (weekChart) {
    weekChart.innerHTML = weekData.map(w => `
      <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
        <div style="font-size:11px;font-weight:700;color:${w.date===today()?'var(--rose)':'var(--t2)'}">${w.count||''}</div>
        <div style="width:100%;border-radius:4px;background:${w.date===today()?'var(--grad)':'#F0E4EA'};height:${Math.max(w.count/maxCount*48,4)}px;transition:height .3s"></div>
        <div style="font-size:10px;color:${w.date===today()?'var(--rose)':'var(--t3)'};font-weight:${w.date===today()?700:400}">${w.day}</div>
      </div>`).join('');
  }

  // Oceny
  const ratingsEl = document.getElementById('dash-ratings');
  if (ratingsEl) {
    if (DB.ratings?.length) {
      ratingsEl.innerHTML = DB.ratings.slice(0,3).map(r => `
        <div class="list-row">
          <div class="av" style="width:32px;height:32px;font-size:11px">${initials(r.name)}</div>
          <div class="row-info"><div class="row-name">${r.name}</div><div class="row-sub">${r.comment}</div></div>
          <span style="font-size:13px">${'⭐'.repeat(r.stars)}</span>
        </div>`).join('');
    } else {
      ratingsEl.innerHTML = '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak ocen — klienci ocenią po wizycie</div></div>';
    }
  }

  // Wizyty dziś
  document.getElementById('dash-today').innerHTML = todayAppts.length ? todayAppts.map(a => {
    const c = getClient(a.cid);
    const emp = DB.employees.find(e => e.id === a.eid);
    const empColor = emp ? emp.color : 'var(--rose)';
    return `<div class="list-row">
      <div class="row-time" style="color:${empColor}">${a.time}</div>
      <div class="row-info"><div class="row-name">${c?.name||'?'}</div><div class="row-sub">${a.svc}${emp?' · '+emp.name.split(' ')[0]:''}</div></div>
      <div style="width:8px;height:8px;border-radius:50%;background:${empColor};flex-shrink:0"></div>
    </div>`;
  }).join('') : '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak wizyt na dziś</div></div>';

  // Wiadomości
  const chatEntries = Object.entries(DB.chats || {}).filter(([,c]) => c.unread);
  document.getElementById('dash-msgs').innerHTML = chatEntries.length ? chatEntries.slice(0,3).map(([id,c]) => {
    const last = c.msgs[c.msgs.length-1];
    return `<div class="list-row clickable" onclick="ownerNav('chat')">
      <div class="av" style="width:32px;height:32px;font-size:11px">${initials(c.name)}</div>
      <div class="row-info"><div class="row-name">${c.name}</div><div class="row-sub">${last?.t||''}</div></div>
      <span class="chip chip-rose">Nowa</span>
    </div>`;
  }).join('') : '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak nowych wiadomości</div></div>';


}

// ─── PENDING ───
function renderPending() {
  const pendingEl = document.getElementById('pending-list');
  const handledEl = document.getElementById('handled-list');
  if (!pendingEl) return;

  const active = DB.pending.filter(p => ['pending', 'awaiting_deposit'].includes(p.status));
  pendingEl.innerHTML = active.map(p => `
    <div class="pending-card" id="pc-${p.id}">
      <div class="pending-header">
        <span style="font-size:18px">⏳</span>
        <div style="flex:1;font-size:13px;font-weight:700;color:#92400E">Prosba o rezerwacje</div>
        <span style="font-size:12px;color:var(--t2)">${p.date} · ${p.time}</span>
      </div>
      <div style="padding:14px">
        <div class="pending-info">
          <div class="pending-item"><strong>${p.name}</strong>Klient</div>
          <div class="pending-item"><strong>${p.svc}</strong>Usluga</div>
          <div class="pending-item"><strong>${p.date}</strong>Data</div>
          <div class="pending-item"><strong>${p.time}</strong>Godzina</div>
        </div>
        ${p.note ? `<div style="background:var(--sand);border-radius:8px;padding:9px 12px;font-size:12px;color:var(--t2);margin-bottom:12px">"${p.note}"</div>` : ''}
        <div class="pending-actions">
          <button class="btn btn-danger btn-sm" style="flex:1" onclick="handlePending(${p.id},'rejected')">Odrzuc</button>
          <button class="btn btn-primary" style="flex:2" onclick="handlePending(${p.id},'accepted')">${p.status === 'awaiting_deposit' ? 'Potwierdź wpłatę i zaakceptuj' : 'Zaakceptuj rezerwację'}</button>
        </div>
      </div>
    </div>
  `).join('') || '<div style="text-align:center;padding:28px;color:var(--t2);font-size:14px">Wszystkie rezerwacje rozpatrzone!</div>';

  if (handledEl) {
    handledEl.innerHTML = DB.handled.map(p => `
      <div class="list-row">
        <div class="row-info"><div class="row-name">${p.name} — ${p.svc}</div><div class="row-sub">${p.date} o ${p.time}</div></div>
        <span class="chip ${p.status==='accepted'?'chip-green':'chip-rose'}">${p.status==='accepted'?'Zaakceptowano':'Odrzucono'}</span>
      </div>
    `).join('') || '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak rozpatrzonych</div></div>';
  }
}

async function handlePending(id, action) {
  const idx = DB.pending.findIndex(p => p.id === id);
  if (idx < 0) return;
  const p = DB.pending[idx];
  const sid = currentSalon?.id || DB.salon_id;

  if (p.employee_id && action === 'accepted') {
    await sb._req('POST', 'rpc/accept_staff_booking', { body: { p_booking: p.supabase_id } });
    await loadRealData();
    updateBadges();
    renderPending();
    initOwnerDashboard();
    toast('Rezerwacja zaakceptowana i przypisana do pracownika.');
    return;
  }

  // 1. Zaktualizuj status w bazie (pending_bookings) — trwale
  if (p.supabase_id) {
    try {
      await sb.patch('pending_bookings', p.supabase_id, { status: action });
    } catch(e) {
      toast('Nie udało się zapisać: ' + e.message);
      return;
    }
  }

  // 2. Usuń z listy lokalnej dopiero po udanym zapisie
  DB.pending.splice(idx, 1);
  p.status = action;
  DB.handled = DB.handled || [];
  DB.handled.unshift(p);

  if (action === 'accepted') {
    // 3. Utwórz prawdziwą wizytę w bazie
    let clientRef = null;
    try {
      // spróbuj znaleźć klienta po telefonie; jeśli brak — utwórz
      const existing = await sb.get('clients', `salon_id=eq.${sid}&phone=eq.${encodeURIComponent(p.phone||'')}`);
      if (existing && existing.length) {
        clientRef = existing[0].id;
      } else if (p.name) {
        const parts = (p.name||'').split(' ');
        const created = await sb.post('clients', {
          salon_id: sid, first_name: parts[0]||p.name, last_name: parts.slice(1).join(' ')||'',
          phone: p.phone||'', email: ''
        });
        clientRef = created?.[0]?.id || null;
      }
    } catch(e) { console.warn('client upsert', e.message); }

    try {
      await sb.post('appointments', {
        salon_id: sid, client_id: clientRef, service: p.svc,
        date: p.date, time: p.time, status: 'confirmed'
      });
      DB.appointments.push({ id: DB.nextId++, cid: clientRef, svc: p.svc, date: p.date, time: p.time, status: 'confirmed' });
    } catch(e) { console.warn('appt create', e.message); }

    // 4. SMS (Pro)
    if (SALON_PLAN === 'pro') {
      sendConfirmationSMS(p.name, p.phone || p.client_phone || '', p.svc, p.date, p.time)
        .then(ok => toast(ok ? 'Rezerwacja zaakceptowana! SMS wysłany 📱' : 'Rezerwacja zaakceptowana! (SMS niedostępny)'));
    } else {
      toast('Rezerwacja zaakceptowana!');
    }
  } else {
    toast('Rezerwacja odrzucona.');
  }

  updateBadges();
  renderPending();
  initOwnerDashboard();
}

function updateBadges() {
  const pn = DB.pending.filter(p => ['pending', 'awaiting_deposit'].includes(p.status)).length;
  const cn = Object.values(DB.chats).filter(c => c.unread).length;

  // Desktop sidebar badges
  const pb = document.getElementById('pending-badge');
  const cb = document.getElementById('chat-badge');
  if (pb) { pb.textContent = pn; pb.style.display = pn > 0 ? '' : 'none'; }
  if (cb) { cb.textContent = cn; cb.style.display = cn > 0 ? '' : 'none'; }

  // Mobile nav badges
  const mpb = document.getElementById('mob-pending-badge');
  const mcb = document.getElementById('mob-chat-badge');
  if (mpb) { mpb.textContent = pn; mpb.style.display = pn > 0 ? 'flex' : 'none'; }
  if (mcb) { mcb.textContent = cn; mcb.style.display = cn > 0 ? 'flex' : 'none'; }
}

// ─── CALENDAR ───
function renderCalendar() {
  const monday = getMonday(DB.weekOffset);
  const dates = Array.from({length:7}, (_,i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return TermifyCore.dateKey(d);
  });

  const days = ['Pon','Wt','Sr','Czw','Pt','Sob','Nd'];
  const start = new Date(monday);
  const end = new Date(monday);
  end.setDate(end.getDate() + 6);

  document.getElementById('week-label').textContent =
    `${start.toLocaleDateString('pl-PL', {day:'numeric',month:'short'})} - ${end.toLocaleDateString('pl-PL', {day:'numeric',month:'short',year:'numeric'})}`;

  const hours = ['8:00','9:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00'];
  const todayStr = today();
  const allAppts = [...DB.appointments, ...DB.pending.filter(p => ['pending', 'awaiting_deposit'].includes(p.status))];

  let html = `<div class="cal-head"><div class="cal-head-cell"></div>${dates.map((d,i) => {
    const isBlocked = DB.blocks.some(b => b.date === d && b.allDay);
    return `<div class="cal-head-cell ${d === todayStr ? 'today' : ''}" style="${isBlocked?'background:#FEE2E2;':''}">${days[i]}<br><strong>${new Date(d+'T00:00').getDate()}</strong>${isBlocked?'<br><span style="font-size:9px;color:#DC2626">'+DB.blocks.find(b=>b.date===d&&b.allDay)?.reason+'</span>':''}</div>`;
  }).join('')}</div>`;

  hours.forEach(hr => {
    html += `<div class="cal-time-row"><div class="cal-time-cell">${hr}</div>${dates.map(date => {
      const appts = allAppts.filter(a => a.date === date && a.time === hr);
      const block = DB.blocks.find(b => b.date === date && (b.time === hr || b.allDay));
      if (block) {
        return `<div class="cal-cell"><div style="background:#FEE2E2;color:#DC2626;border-radius:4px;padding:3px 5px;font-size:10px;font-weight:600;border-left:2px solid #DC2626;cursor:pointer" onclick="if(confirm('Usunąć blokadę?'))removeBlock(${block.id})">🚫 ${block.reason}</div></div>`;
      }
      return `<div class="cal-cell">${appts.map(a => {
        const c = getClient(a.cid) || { name: a.name || '?' };
        const isPending = a.status === 'pending';
        const emp = DB.employees.find(e => e.id === a.eid);
        const empColor = emp ? emp.color : '#522F1C';
        const bgColor = isPending ? 'var(--aml)' : empColor + '22';
        const textColor = isPending ? '#92400E' : empColor;
        const borderColor = isPending ? 'var(--am)' : empColor;
        return `<div style="background:${bgColor};color:${textColor};border-radius:4px;padding:3px 5px;font-size:10px;font-weight:600;border-left:2px solid ${borderColor};cursor:pointer;margin-bottom:2px" onclick="openApptActions(${a.id})">
          ${c.name.split(' ')[0]}<br><span style="opacity:.75">${a.svc.split(' ')[0]}${isPending?' ⏳':''}</span>
        </div>`;
      }).join('')}</div>`;
    }).join('')}</div>`;
  });

  document.getElementById('cal-grid').innerHTML = html;
}

function getMonday(offset = 0) {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff + offset * 7);
  return d;
}

function changeWeek(dir) { DB.weekOffset += dir; renderCalendar(); }

// Okno akcji wizyty: Zrealizowano / Anulowano / Klient nie przyszedł
function openApptActions(apptId) {
  const a = DB.appointments.find(x => x.id === apptId) || DB.pending.find(x => x.id === apptId);
  if (!a) { toast('Nie znaleziono wizyty'); return; }
  const c = getClient(a.cid) || { name: a.name || 'Klient', id: a.cid };

  // Sprawdz okno czasowe: mozna oznaczac od 7 dni wstecz do dzis
  const today = new Date(); today.setHours(0,0,0,0);
  const apptDate = new Date(a.date + 'T00:00:00');
  const diffDays = Math.round((today - apptDate) / 86400000); // dodatnie = przeszlosc

  let actionsHtml;
  if (diffDays < 0) {
    // Wizyta w przyszlosci
    actionsHtml = `<div style="background:#FEF6E9;border:1px solid #F0D9A8;border-radius:12px;padding:14px 16px;font-size:13px;color:#92400E;text-align:center">⏳ Ta wizyta jeszcze się nie odbyła.<br>Oznaczysz ją po terminie.</div>`;
  } else if (diffDays > 7) {
    // Starsza niz 7 dni
    actionsHtml = `<div style="background:#F3E9DE;border:1px solid var(--bd);border-radius:12px;padding:14px 16px;font-size:13px;color:var(--t2);text-align:center">🔒 Ta wizyta jest starsza niż 7 dni.<br>Nie można już zmienić jej statusu.</div>`;
  } else {
    // W oknie (0-7 dni wstecz) — pelne akcje
    actionsHtml = `
    <div onclick="setApptStatus(${apptId},'done')" style="border:1.5px solid var(--bd);border-radius:12px;padding:13px 16px;cursor:pointer;margin-bottom:9px;display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600" onmouseover="this.style.borderColor='#1E7A46'" onmouseout="this.style.borderColor='var(--bd)'">✅ Zrealizowano</div>
    <div onclick="setApptStatus(${apptId},'cancelled')" style="border:1.5px solid var(--bd);border-radius:12px;padding:13px 16px;cursor:pointer;margin-bottom:9px;display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600" onmouseover="this.style.borderColor='#E8924A'" onmouseout="this.style.borderColor='var(--bd)'">🚫 Anulowano</div>
    <div onclick="setApptStatus(${apptId},'noshow')" style="border:1.5px solid #FDE8E8;background:#FDF5F5;border-radius:12px;padding:13px 16px;cursor:pointer;display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600;color:#C0392B" onmouseover="this.style.borderColor='#C0392B'" onmouseout="this.style.borderColor='#FDE8E8'">⛔ Klient nie przyszedł</div>`;
  }

  const html = `
    <div style="font-family:-apple-system,Inter,sans-serif;font-size:20px;font-weight:600;margin-bottom:2px">${c.name}</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:18px">${a.svc} · ${a.date} o ${a.time}</div>
    ${actionsHtml}
    <div onclick="closeSimpleModal()" style="text-align:center;margin-top:14px;font-size:13px;color:var(--t2);cursor:pointer">Zamknij</div>
  `;
  showSimpleModal(html);
}

async function setApptStatus(apptId, status) {
  const a = DB.appointments.find(x => x.id === apptId) || DB.pending.find(x => x.id === apptId);
  if (!a) return;
  const c = getClient(a.cid);

  // Zapis statusu wizyty do bazy (jesli ma supabase_id)
  if (a.supabase_id) {
    try { await sb.patch('appointments', a.supabase_id, { status: status==='done'?'completed':status }); }
    catch(e) { console.warn('appt status', e.message); }
  }
  a.status = status;
  closeSimpleModal();

  // Zrealizowana wizyta buduje zaufanie — zwieksz licznik wizyt klienta
  if (status === 'done' && c) {
    c.visits = (c.visits || 0) + 1;
    if (c.supabase_id) {
      try { await sb.patch('clients', c.supabase_id, { visits: c.visits }); }
      catch(e) { console.warn('visits update', e.message); }
    }
  }

  if (status === 'noshow') {
    // Zaproponuj czarna liste
    if (c) {
      const html = `
        <div style="font-size:34px;text-align:center;margin-bottom:10px">⛔</div>
        <div style="font-family:-apple-system,Inter,sans-serif;font-size:19px;font-weight:600;text-align:center;margin-bottom:6px">Klient nie przyszedł</div>
        <div style="font-size:13.5px;color:var(--t2);text-align:center;margin-bottom:20px">Czy dodać <b>${c.name}</b> na czarną listę? Przy kolejnej rezerwacji online będzie musiał wpłacić zadatek.</div>
        <div style="display:flex;gap:10px">
          <button onclick="closeSimpleModal()" style="flex:1;padding:12px;border:1.5px solid var(--bd);border-radius:100px;background:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Nie, dziękuję</button>
          <button onclick="setClientStatus(${c.id},'blacklist')" style="flex:1;padding:12px;border:none;border-radius:100px;background:#C0392B;color:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Na czarną listę</button>
        </div>
      `;
      showSimpleModal(html);
    } else {
      toast('Oznaczono jako nieobecność');
    }
  } else {
    toast(status==='done'?'Wizyta zrealizowana ✅':'Wizyta anulowana');
  }
  renderCalendar();
}

// ─── CLIENTS ───
// ─── EMPLOYEES ───
function renderEmployees() {
  const el = document.getElementById('employees-list');
  if (!el) return;

  el.innerHTML = DB.employees.map(emp => `
    <div class="card">
      <div style="display:flex;align-items:center;gap:14px;padding:16px">
        <div style="width:48px;height:48px;border-radius:50%;background:${emp.color};color:white;font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">${initials(emp.name)}</div>
        <div style="flex:1">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px">
            <div style="font-size:15px;font-weight:700;color:var(--t)">${emp.name}</div>
            <span class="chip ${emp.role==='owner'?'chip-rose':'chip-purple'}">${emp.role==='owner'?'Właścicielka':'Pracownik'}</span>
            ${emp.active?'<span class="chip chip-green">Aktywna</span>':'<span class="chip chip-gray">Nieaktywna</span>'}
          </div>
          <div style="font-size:12px;color:var(--t2)">Usługi: ${TermifyCore.escapeHTML(emp.services.length ? emp.services.map(id => DB.services.find(s => s.id === id)?.name || id).join(', ') : 'Wszystkie usługi salonu')}</div>
          <div style="font-size:11px;color:var(--t3);margin-top:2px">${emp.can_see_all?'Widzi wszystkie wizyty salonu':'Widzi tylko swoje wizyty'}</div>
        </div>
        <div style="display:flex;gap:6px">
          ${emp.role !== 'owner' ? `
          <button class="btn btn-ghost btn-sm" onclick="toggleEmployee(${emp.id})">${emp.active?'Dezaktywuj':'Aktywuj'}</button>
          ` : ''}
          ${emp.supabase_id ? `<button class="btn btn-ghost btn-sm" onclick="editEmployeeServices(${emp.id})">Usługi</button>` : ''}
        </div>
      </div>
      <div style="background:var(--sand);padding:10px 16px;border-top:1px solid var(--bd);display:flex;gap:16px">
        <div style="font-size:12px;color:var(--t2)">Wizyty dziś: <strong style="color:var(--t)">${DB.appointments.filter(a=>a.date===today()&&a.eid===emp.id).length}</strong></div>
        <div style="font-size:12px;color:var(--t2)">Wizyty w tym mies.: <strong style="color:var(--t)">${DB.appointments.filter(a=>a.eid===emp.id).length}</strong></div>
        <div style="display:flex;align-items:center;gap:4px;margin-left:auto">
          <div style="width:12px;height:12px;border-radius:50%;background:${emp.color};flex-shrink:0"></div>
          <span style="font-size:11px;color:var(--t2)">Kolor w kalendarzu</span>
        </div>
      </div>
    </div>
  `).join('');
}

function editEmployeeServices(id) {
  const employee = DB.employees.find(person => person.id === id);
  if (!employee?.supabase_id) return toast('Najpierw zapisz pracownika w bazie.');
  const escape = TermifyCore.escapeHTML;
  showSimpleModal('<h2>Usługi pracownika</h2><p>' + escape(employee.name) +
    '</p><p class="account-note">Zaznacz wykonywane usługi. Brak zaznaczeń oznacza wszystkie usługi salonu.</p><div id="employee-service-options">' +
    DB.services.map(service => '<label style="display:flex;align-items:center;gap:12px;padding:12px 0"><input type="checkbox" value="' + escape(service.id) + '" ' +
      (employee.services.includes(service.id) || employee.services.includes(service.name) ? 'checked' : '') + '><span>' + escape(service.name) + '</span></label>').join('') +
    '</div><button class="btn-full" onclick="saveEmployeeServices(' + id + ')">Zapisz usługi</button>');
}

async function saveEmployeeServices(id) {
  const employee = DB.employees.find(person => person.id === id);
  if (!employee?.supabase_id) throw new Error('Nie znaleziono pracownika.');
  const services = Array.from(document.querySelectorAll('#employee-service-options input:checked')).map(input => input.value);
  const known = new Set(DB.services.map(service => service.id));
  if (services.some(service => !known.has(service))) throw new Error('Odśwież listę usług.');
  await sb.patch('employees', employee.supabase_id, { services });
  employee.services = services;
  closeSimpleModal();
  renderEmployees();
  toast('Usługi pracownika zapisane.');
}

async function toggleEmployee(id) {
  const employee = DB.employees.find(item => item.id === id);
  if (!employee?.supabase_id) throw new Error('Najpierw zapisz pracownika w bazie.');
  const active = !employee.active;
  await sb.patch('employees', employee.supabase_id, { active });
  employee.active = active;
  renderEmployees();
  toast(active ? 'Pracownik aktywowany.' : 'Pracownik dezaktywowany.');
}

let selectedEmpColor = '#522F1C';
function selectEmpColor(el, color) {
  document.querySelectorAll('.emp-color-dot').forEach(d => d.style.border = '3px solid transparent');
  el.style.border = '3px solid #1a1a1a';
  selectedEmpColor = color;
}

async function saveSmsapiToken() {
  const token = document.getElementById('smsapi-token-input')?.value.trim();
  if (!token) { toast('Wklej token SMSAPI!'); return; }
  localStorage.setItem('salon_smsapi_token', token);

  // Zapisz też do Supabase jeśli zalogowany
  if (DB.salon_id) {
    await sb.patch('salons', DB.salon_id, { smsapi_token: token });
  }
  toast('Token SMSAPI zapisany! 📱 SMS-y będą wysyłane z Twojego konta.');
}

function saveProfile() {
  const fn = document.getElementById('profile-fn')?.value.trim() || '';
  const ln = document.getElementById('profile-ln')?.value.trim() || '';
  const fullName = `${fn} ${ln}`.trim();
  // Zapisz w localStorage
  localStorage.setItem('termify_profile', JSON.stringify({
    fn, ln, fullName,
    email: document.getElementById('profile-email')?.value,
    phone: document.getElementById('profile-phone')?.value,
    bio: document.getElementById('profile-bio')?.value,
    ig: document.getElementById('profile-ig')?.value,
    fb: document.getElementById('profile-fb')?.value,
  }));
  updateProfileName();
  toast('Profil zapisany na tym urządzeniu.');
}

function loadProfile() {
  // Wczytaj z localStorage lub z currentUser
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('termify_profile') || '{}'); } catch (_) { localStorage.removeItem('termify_profile'); }
  const name = saved.fullName || currentUser?.user_metadata?.full_name || currentSalon?.name || '';
  const email = saved.email || currentUser?.email || '';
  const parts = name.split(' ');

  const fn = document.getElementById('profile-fn');
  const ln = document.getElementById('profile-ln');
  const em = document.getElementById('profile-email');
  const ph = document.getElementById('profile-phone');
  const bi = document.getElementById('profile-bio');
  const ig = document.getElementById('profile-ig');
  const fb = document.getElementById('profile-fb');

  if (fn) fn.value = saved.fn || parts[0] || '';
  if (ln) ln.value = saved.ln || parts.slice(1).join(' ') || '';
  if (em) em.value = email;
  if (ph) ph.value = saved.phone || '';
  if (bi) bi.value = saved.bio || '';
  if (ig) ig.value = saved.ig || '';
  if (fb) fb.value = saved.fb || '';

  updateProfileName();
}

function updateProfileName() {
  const fn = document.getElementById('profile-fn')?.value || '';
  const ln = document.getElementById('profile-ln')?.value || '';
  const name = `${fn} ${ln}`.trim() || 'Twój profil';
  const dn = document.getElementById('profile-display-name');
  const pi = document.getElementById('profile-initials');
  if (dn) dn.textContent = name;
  if (pi) pi.textContent = initials(name);
}

async function saveEmployee() {
  const name = document.getElementById('emp-name').value.trim();
  if (!name || !DB.salon_id) throw new Error('Podaj nazwę pracownika i skonfiguruj salon.');
  const values = {
    salon_id: DB.salon_id, name, role: 'employee', color: selectedEmpColor,
    phone: document.getElementById('emp-phone').value.trim(),
    email: document.getElementById('emp-email').value.trim(),
    services: [], active: true, can_see_all: document.getElementById('emp-perm').value === 'all'
  };
  const saved = await sb.post('employees', values);
  if (!saved?.id) throw new Error('Serwer nie potwierdził zapisu pracownika.');
  DB.employees.push({ ...values, id: DB.nextId++, supabase_id: saved.id });
  closeModal('modal-employee');
  renderEmployees();
  toast('Pracownik zapisany.');
}

// ─── TRYB REZERWACJI ───
let BOOKING_MODE = 'auto'; // 'auto' | 'manual' | 'hybrid'

function setBookingMode(mode) {
  BOOKING_MODE = mode;
  const labels = { auto: 'Automatyczna', manual: 'Reczna akceptacja', hybrid: 'Hybrydowa' };

  // Reset wszystkich opcji
  ['auto','manual','hybrid'].forEach(m => {
    const el = document.getElementById(`bm-${m}`);
    if (!el) return;
    const dot = el.querySelector('div > div');
    if (m === mode) {
      el.style.border = '1.5px solid var(--rose)';
      el.style.background = 'var(--blush)';
      if (dot) { dot.style.border = '2px solid var(--rose)'; dot.innerHTML = '<div style="width:10px;height:10px;border-radius:50%;background:var(--rose)"></div>'; }
    } else {
      el.style.border = '1.5px solid var(--bd)';
      el.style.background = 'transparent';
      if (dot) { dot.style.border = '2px solid var(--bd)'; dot.innerHTML = ''; }
    }
  });

  const label = document.getElementById('bm-current-label');
  if (label) label.textContent = labels[mode];
  toast(`Tryb rezerwacji: ${labels[mode]}`);
}

// Sprawdz czy rezerwacja wymaga akceptacji
function requiresApproval(source) {
  // source: 'client' (klient) lub 'ai' (AI czat)
  if (BOOKING_MODE === 'auto') return false;
  if (BOOKING_MODE === 'manual') return true;
  if (BOOKING_MODE === 'hybrid') return source === 'client'; // AI auto, klient ręcznie
  return true;
}

function renderClients(query = '') {
  const filtered = DB.clients.filter(c =>
    c.name.toLowerCase().includes(query.toLowerCase()) || c.phone.includes(query)
  );
  document.getElementById('clients-list').innerHTML = filtered.map(c => {
    const tag = c.visits >= 15 ? 'VIP' : c.visits >= 8 ? 'Stala' : 'Nowa';
    const tagCls = c.visits >= 15 ? 'chip-amber' : c.visits >= 8 ? 'chip-rose' : 'chip-purple';
    // Status klienta (zaufany/neutralny/czarna lista)
    const st = c.status || 'neutral';
    const stMap = {
      trusted:   { label: '✓ Zaufany',      bg:'#E6F4EA', col:'#1E7A46' },
      neutral:   { label: 'Neutralny',       bg:'#F3E9DE', col:'#7A6A5C' },
      blacklist: { label: '⛔ Czarna lista',  bg:'#FDE8E8', col:'#C0392B' }
    };
    const s = stMap[st] || stMap.neutral;
    const stBadge = `<span style="background:${s.bg};color:${s.col};font-size:10.5px;font-weight:700;padding:3px 9px;border-radius:100px;white-space:nowrap">${s.label}</span>`;
    return `<div class="list-row">
      <div class="av" style="width:36px;height:36px;font-size:12px;${st==='blacklist'?'background:#C0392B':''}">${initials(c.name)}</div>
      <div class="row-info"><div class="row-name">${c.name}</div><div class="row-sub">${c.phone} · ${c.visits} wizyt${c.note ? ' · ' + c.note : ''}</div></div>
      ${stBadge}
      <span class="chip ${tagCls}">${tag}</span>
      <button class="btn btn-ghost btn-sm" style="margin-left:4px;font-size:11px" onclick="openClientStatus(${c.id})" title="Zmień status">🏷️</button>
      <button class="btn btn-ghost btn-sm" style="margin-left:4px;font-size:11px" onclick="openEditClient(${c.id})">Edytuj</button>
      <button class="btn btn-ghost btn-sm" style="margin-left:4px;font-size:11px" onclick="sendBookingLinkSMS(${c.id})" title="Wyślij SMS z linkiem">📱</button>
    </div>`;
  }).join('') || '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak wynikow</div></div>';
}

// Okno zmiany statusu klienta
function openClientStatus(id) {
  const c = DB.clients.find(c => c.id === id);
  if (!c) return;
  const cur = c.status || 'neutral';
  const opt = (val, label, desc, col) =>
    `<div onclick="setClientStatus(${id},'${val}')" style="border:2px solid ${cur===val?col:'var(--bd)'};background:${cur===val?col+'11':'white'};border-radius:12px;padding:14px 16px;cursor:pointer;margin-bottom:10px;transition:all .15s">
      <div style="font-size:14px;font-weight:700;color:${col}">${label}${cur===val?' ✓':''}</div>
      <div style="font-size:12px;color:var(--t2);margin-top:2px">${desc}</div>
    </div>`;
  const html = `
    <div style="font-family:-apple-system,Inter,sans-serif;font-size:20px;font-weight:600;margin-bottom:4px">Status klienta</div>
    <div style="font-size:13px;color:var(--t2);margin-bottom:18px">${c.name}</div>
    ${opt('trusted','✓ Zaufany','Rezerwuje bez zadatku, od ręki. Priorytet.','#1E7A46')}
    ${opt('neutral','Neutralny','Nowy klient — zadatek do 4 zrealizowanych wizyt, potem zaufany.','#7A6A5C')}
    ${opt('blacklist','⛔ Czarna lista','Całkowita blokada — nie może rezerwować online.','#C0392B')}
  `;
  showSimpleModal(html);
}

async function setClientStatus(id, status) {
  const c = DB.clients.find(c => c.id === id);
  if (!c) return;
  // Zapis do bazy
  if (c.supabase_id) {
    try {
      await sb.patch('clients', c.supabase_id, { status });
    } catch(e) { toast('Nie udało się zapisać: ' + e.message); return; }
  }
  c.status = status;
  closeSimpleModal();
  const label = status==='blacklist'?'czarną listę':status==='trusted'?'zaufanych':'neutralnych';
  toast(`${c.name} → ${label}`);
  renderClients(document.getElementById('client-search-input')?.value || '');
}

// Prosty modal (reużywalny)
function showSimpleModal(innerHtml) {
  let m = document.getElementById('simple-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'simple-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(46,29,20,.4);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
    m.onclick = (e) => { if (e.target === m) closeSimpleModal(); };
    document.body.appendChild(m);
  }
  m.innerHTML = `<div style="background:white;border-radius:20px;padding:24px;max-width:380px;width:100%;box-shadow:0 20px 60px rgba(82,47,28,.3)">${innerHtml}</div>`;
  m.style.display = 'flex';
}
function closeSimpleModal() {
  const m = document.getElementById('simple-modal');
  if (m) m.style.display = 'none';
}

function sendInviteSMS() {
  const phone = prompt('Podaj numer telefonu klientki (np. +48 600 000 000):');
  if (!phone) return;
  const link = getSalonLink();
  const salonName = currentSalon?.name || 'Salon';
  const msg = `Hej! Zapraszamy do rezerwacji online w ${salonName}. Kliknij link: ${link}`;
  sendSMS(phone, msg, true).then(ok => {
    if (ok) toast('Zaproszenie wysłane! 📱');
    else toast('Błąd wysyłki — sprawdź numer');
  });
}

async function sendBookingLinkSMS(clientId) {
  const c = DB.clients.find(c => c.id === clientId);
  if (!c || !c.phone) { toast('Brak numeru telefonu klientki!'); return; }

  const link = getSalonLink();
  const firstName = c.name.split(' ')[0];
  const salonName = currentSalon?.name || document.getElementById('sidebar-salon-name')?.textContent || 'Salon';
  const msg = `Czesc ${firstName}! Zapraszamy do rezerwacji w ${salonName}: ${link}`;

  const btn = event?.target;
  if (btn) { btn.textContent = '...'; btn.disabled = true; }

  const ok = await sendSMS(c.phone, msg, true);

  if (ok) {
    toast(`SMS z linkiem wysłany do ${firstName}! 📱`);
    if (btn) { btn.textContent = '✓'; btn.style.color = 'var(--gr)'; }
  } else {
    toast('Błąd wysyłki SMS');
    if (btn) { btn.textContent = '📱'; btn.disabled = false; }
  }
}

function openEditClient(id) {
  const c = DB.clients.find(c => c.id === id);
  if (!c) return;
  document.getElementById('edit-client-id').value = id;
  document.getElementById('edit-client-fn').value = c.name.split(' ')[0] || '';
  document.getElementById('edit-client-ln').value = c.name.split(' ').slice(1).join(' ') || '';
  document.getElementById('edit-client-phone').value = c.phone || '';
  document.getElementById('edit-client-email').value = c.email || '';
  document.getElementById('edit-client-note').value = c.note || '';
  document.getElementById('edit-client-visits').value = c.visits || 0;
  openModal('modal-edit-client');
}

async function saveEditClient() {
  const id = Number(document.getElementById('edit-client-id').value);
  const client = DB.clients.find(item => item.id === id);
  if (!client?.supabase_id || !DB.salon_id) throw new Error('Klient nie jest zapisany w bazie.');
  const firstName = document.getElementById('edit-client-fn').value.trim();
  if (!firstName) throw new Error('Podaj imię klienta.');
  const values = {
    name: (firstName + ' ' + document.getElementById('edit-client-ln').value.trim()).trim(),
    phone: TermifyCore.normalizePhone(document.getElementById('edit-client-phone').value),
    email: document.getElementById('edit-client-email').value.trim(),
    note: document.getElementById('edit-client-note').value.trim(),
    visits: Math.max(0, Number.parseInt(document.getElementById('edit-client-visits').value) || 0)
  };
  await sb.patch('clients', client.supabase_id, values);
  Object.assign(client, values);
  closeModal('modal-edit-client');
  renderClients(document.getElementById('client-search-input')?.value || '');
  renderLoyalty();
  toast('Zmiany klienta zapisane.');
}

function saveBlock() {
  const reason = document.getElementById('block-reason').value;
  const from = document.getElementById('block-from').value;
  const to = document.getElementById('block-to').value || from;
  const timeFrom = document.getElementById('block-time-from').value;
  const timeTo = document.getElementById('block-time-to').value;
  if (!from) { toast('Wybierz datę!'); return; }

  // Dodaj blokady dla każdego dnia w zakresie
  const hours = ['9:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00'];
  const start = new Date(from);
  const end = new Date(to);
  let count = 0;

  for (let d = new Date(start); d <= end; d.setDate(d.getDate()+1)) {
    const ds = TermifyCore.dateKey(d);
    if (timeFrom && timeTo) {
      // Blokada godzinowa
      hours.filter(h => h >= timeFrom && h <= timeTo).forEach(h => {
        DB.blocks.push({ id: DB.nextId++, date: ds, time: h, reason, allDay: false });
        count++;
      });
    } else {
      // Cały dzień
      DB.blocks.push({ id: DB.nextId++, date: ds, time: 'allday', reason, allDay: true });
      count++;
    }
  }

  closeModal('modal-block');
  renderCalendar();
  toast(`Zablokowano ${count} termin${count===1?'':'ów'} (${reason})`);
}

function removeBlock(id) {
  DB.blocks = DB.blocks.filter(b => b.id !== id);
  renderCalendar();
  toast('Blokada usunięta');
}

// ─── ONBOARDING ───
const OB_QUICK_SVCS = {
  beauty: [
    {name:'Manicure hybrydowy', dur:'60 min', price:120},
    {name:'Manicure klasyczny', dur:'45 min', price:80},
    {name:'Pedicure', dur:'60 min', price:130},
    {name:'Przedłużanie rzęs', dur:'120 min', price:200},
    {name:'Stylizacja brwi', dur:'30 min', price:70},
    {name:'Henna brwi', dur:'30 min', price:60},
  ],
  barber: [
    {name:'Strzyżenie', dur:'30 min', price:50},
    {name:'Broda', dur:'20 min', price:40},
    {name:'Strzyżenie + broda', dur:'45 min', price:80},
    {name:'Golenie', dur:'20 min', price:35},
  ],
  hair: [
    {name:'Strzyżenie damskie', dur:'60 min', price:100},
    {name:'Strzyżenie męskie', dur:'30 min', price:50},
    {name:'Farbowanie', dur:'120 min', price:200},
    {name:'Koloryzacja', dur:'150 min', price:250},
  ],
  spa: [
    {name:'Masaż relaksacyjny', dur:'60 min', price:150},
    {name:'Masaż sportowy', dur:'60 min', price:170},
    {name:'Peeling ciała', dur:'45 min', price:120},
  ],
  cosmet: [
    {name:'Oczyszczanie twarzy', dur:'60 min', price:150},
    {name:'Zabieg nawilżający', dur:'60 min', price:180},
    {name:'Mikrodermabrazja', dur:'45 min', price:200},
  ],
};

let obServices = [];
let obHours = {
  mon: {open:true, from:'09:00', to:'18:00'},
  tue: {open:true, from:'09:00', to:'18:00'},
  wed: {open:true, from:'09:00', to:'18:00'},
  thu: {open:true, from:'09:00', to:'18:00'},
  fri: {open:true, from:'09:00', to:'18:00'},
  sat: {open:false, from:'10:00', to:'16:00'},
  sun: {open:false, from:'10:00', to:'14:00'},
};
const DAY_NAMES = {mon:'Poniedziałek',tue:'Wtorek',wed:'Środa',thu:'Czwartek',fri:'Piątek',sat:'Sobota',sun:'Niedziela'};

function obNext(step) {
  if (step === 2) {
    // Walidacja krok 1
    const name = document.getElementById('ob-salon-name')?.value.trim();
    if (!name) { toast('Podaj nazwę salonu!'); return; }
    // Zapisz dane salonu
    localStorage.setItem('ob_salon', JSON.stringify({
      name, 
      addr: document.getElementById('ob-salon-addr')?.value,
      phone: document.getElementById('ob-salon-phone')?.value,
      email: document.getElementById('ob-salon-email')?.value,
      desc: document.getElementById('ob-salon-desc')?.value,
    }));
    // Aktualizuj nazwę w sidebarze
    const sn = document.getElementById('sidebar-salon-name');
    if (sn) sn.textContent = name;
  }

  // Pokaż odpowiedni krok
  [1,2,3,4].forEach(i => {
    const el = document.getElementById(`ob-step-${i}`);
    if (el) el.style.display = i === step ? 'block' : 'none';
  });

  // Aktualizuj progress
  const pct = Math.round((step/4)*100);
  const prog = document.getElementById('ob-progress');
  const label = document.getElementById('ob-step-label');
  const pctEl = document.getElementById('ob-step-pct');
  if (prog) prog.style.width = pct + '%';
  if (label) label.textContent = `Krok ${step} z 4`;
  if (pctEl) pctEl.textContent = pct + '%';

  // Inicjalizuj krok
  if (step === 2) obInitServices();
  if (step === 3) obInitHours();
}

function obInitServices() {
  const industry = selectedIndustry || DB.industry || 'beauty';
  const quickSvcs = OB_QUICK_SVCS[industry] || OB_QUICK_SVCS.beauty;

  // Quick select buttons
  const qEl = document.getElementById('ob-quick-svcs');
  if (qEl) {
    qEl.innerHTML = quickSvcs.map(s => `
      <button onclick="obQuickAdd('${s.name}',${s.price},'${s.dur}')" 
        style="background:var(--sand);border:1.5px solid var(--bd);border-radius:20px;padding:6px 14px;font-size:12px;font-weight:500;cursor:pointer;font-family:'Inter',sans-serif;color:var(--t);transition:all .15s"
        onmouseover="this.style.background='var(--blush)';this.style.borderColor='var(--rose)';this.style.color='var(--rose)'"
        onmouseout="this.style.background='var(--sand)';this.style.borderColor='var(--bd)';this.style.color='var(--t)'">
        + ${s.name}
      </button>`).join('');
  }
  obRenderServices();
}

function obQuickAdd(name, price, dur) {
  if (!obServices.find(s => s.name === name)) {
    obServices.push({name, price, dur});
    obRenderServices();
  }
}

function obAddService() {
  obServices.push({name:'', price:100, dur:'60 min'});
  obRenderServices();
}

function obRenderServices() {
  const el = document.getElementById('ob-services-list');
  if (!el) return;
  el.innerHTML = obServices.map((s,i) => `
    <div style="display:flex;gap:8px;align-items:center;background:white;border:1px solid var(--bd);border-radius:10px;padding:10px 12px">
      <input type="text" value="${s.name}" placeholder="Nazwa usługi" 
        oninput="obServices[${i}].name=this.value"
        style="flex:2;border:none;outline:none;font-size:13px;font-family:'Inter',sans-serif;color:var(--t)">
      <input type="number" value="${s.price}" min="0"
        oninput="obServices[${i}].price=parseInt(this.value)||0"
        style="width:70px;border:none;border-left:1px solid var(--bd);outline:none;font-size:13px;font-family:'Inter',sans-serif;color:var(--t);text-align:right;padding-left:8px">
      <span style="font-size:12px;color:var(--t2);flex-shrink:0">zł</span>
      <button onclick="obServices.splice(${i},1);obRenderServices()" 
        style="background:none;border:none;color:var(--t3);cursor:pointer;font-size:16px;flex-shrink:0;padding:0 4px">✕</button>
    </div>`).join('') || '<div style="font-size:13px;color:var(--t2);text-align:center;padding:12px">Wybierz usługi z listy lub dodaj własne</div>';
}

function obInitHours() {
  const el = document.getElementById('ob-hours-grid');
  if (!el) return;
  el.innerHTML = Object.entries(obHours).map(([day, h]) => `
    <div style="display:flex;align-items:center;gap:12px;padding:10px 14px;background:white;border:1px solid var(--bd);border-radius:10px">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;min-width:130px">
        <input type="checkbox" ${h.open?'checked':''} onchange="obHours['${day}'].open=this.checked;obInitHours()" style="width:16px;height:16px;accent-color:var(--rose)">
        <span style="font-size:13px;font-weight:${h.open?'600':'400'};color:${h.open?'var(--t)':'var(--t3)'}">${DAY_NAMES[day]}</span>
      </label>
      ${h.open ? `
        <input type="time" value="${h.from}" onchange="obHours['${day}'].from=this.value" style="border:1px solid var(--bd);border-radius:6px;padding:4px 8px;font-size:13px;font-family:'Inter',sans-serif">
        <span style="color:var(--t2);font-size:13px">—</span>
        <input type="time" value="${h.to}" onchange="obHours['${day}'].to=this.value" style="border:1px solid var(--bd);border-radius:6px;padding:4px 8px;font-size:13px;font-family:'Inter',sans-serif">
      ` : `<span style="font-size:12px;color:var(--t3)">Nieczynne</span>`}
    </div>`).join('');
}

function obCopyLink() {
  copySalonLink();
}

function getSalonLink() {
  const slug = DB.salon_id || currentSalon?.id || 'demo';
  return `${window.TermifyConfig.siteOrigin}/app.html?salon=${encodeURIComponent(slug)}`;
}

function copySalonLink() {
  const link = getSalonLink();
  navigator.clipboard.writeText(link).then(() => {
    toast('Link skopiowany! 📋');
  }).catch(() => {
    const el = document.createElement('textarea');
    el.value = link;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    toast('Link skopiowany! 📋');
  });
}

function updateSalonLink() {
  const link = getSalonLink();
  const shortLink = link.replace('https://', '');
  const el = document.getElementById('salon-link');
  if (el) el.textContent = shortLink;
  const obLink = document.getElementById('ob-salon-link');
  if (obLink) obLink.textContent = shortLink;
}

async function checkSalonParam() {
  const params = new URLSearchParams(window.location.search);
  const salonId = params.get('salon');
  if (!salonId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(salonId)) return false;

  try {
    const salons = await sb.get('salons', `id=eq.${encodeURIComponent(salonId)}&select=id,name,industry,address,phone`);
    if (salons.length) {
      const s = salons[0];
      const mapped = {
        id: 999, supabase_id: s.id, name: s.name,
        addr: s.address || '', phone: s.phone || '',
        rating: '—', reviews: 0,
        emoji: getIndustryEmoji(s.industry),
        color: '#1a1a1a', color2: '#333', open: null,
        tags: getIndustryTags(s.industry),
      };
      window.REAL_SALONS = [mapped];
      DB.activeSalon = mapped;
      DB.industry = s.industry || 'beauty';
      showScreen('s-client');
      const name = localStorage.getItem('termify_name') || 'Gość';
      const av = document.getElementById('client-av');
      if (av) av.textContent = initials(name);
      clientTab('discover');
      await openClientSalon(999);
      return true;
    }
  } catch(e) { console.log('Błąd ładowania salonu:', e); }
  return false;
}


async function obFinish() {
  const obSalon = JSON.parse(localStorage.getItem('ob_salon') || '{}');
  const btn = document.querySelector('#ob-step-4 button');
  if (btn) { btn.textContent = 'Zapisywanie...'; btn.disabled = true; }

  try {
    // 1. Zaktualizuj dane salonu
    if (DB.salon_id && obSalon.name) {
      await sb.patch('salons', DB.salon_id, {
        name: obSalon.name,
        address: obSalon.addr || null,
        phone: obSalon.phone || null,
        description: obSalon.desc || null,
      });
      const sn = document.getElementById('sidebar-salon-name');
      if (sn) sn.textContent = obSalon.name;
    }

    // 2. Zapisz usługi
    if (obServices.length > 0 && DB.salon_id) {
      for (const svc of obServices) {
        if (svc.name.trim()) {
          await sb.post('services', {
            salon_id: DB.salon_id,
            name: svc.name.trim(),
            duration: svc.dur || '60 min',
            price: parseInt(svc.price) || 0,
          });
        }
      }
      DB.services = obServices;
    }

    // 3. Zapisz godziny pracy
    if (DB.salon_id) {
      for (const [day, h] of Object.entries(obHours)) {
        await sb.post('working_hours', {
          salon_id: DB.salon_id,
          day: day,
          is_open: h.open,
          time_from: h.from,
          time_to: h.to,
        });
      }
      DB.hours = obHours;
    }

    localStorage.setItem('termify_onboarded_' + (currentUser?.id || 'demo'), '1');
    toast('Salon skonfigurowany! 🎉');
  } catch(e) {
    console.error('Błąd zapisu onboardingu:', e);
    toast('Błąd zapisu — sprawdź połączenie');
    if (btn) { btn.textContent = 'Przejdź do panelu →'; btn.disabled = false; }
    return;
  }

  enterOwnerPanel();
}

function checkOnboarding() {
  // Pokaż onboarding jeśli salon jest pusty I nie był jeszcze ukończony dla tego usera
  const done = localStorage.getItem('termify_onboarded_' + (currentUser?.id || 'demo'));
  return !done;
}


function renderLoyalty() {
  document.getElementById('loyalty-list').innerHTML = DB.clients.map(c => {
    const filled = Math.min(c.visits, 10);
    const dots = Array.from({length:10}, (_,i) =>
      `<div class="l-dot ${i < filled ? (c.visits >= 10 && i === 9 ? 'reward' : 'filled') : ''}"></div>`
    ).join('');
    const label = c.visits >= 10 ? `Nagroda dostepna! (${c.visits} wizyt)` : `${c.visits}/10 — jeszcze ${10-c.visits} do nagrody`;
    return `<div class="card">
      <div class="card-header">
        <div style="display:flex;align-items:center;gap:10px">
          <div class="av" style="width:34px;height:34px;font-size:12px">${initials(c.name)}</div>
          <div class="card-title">${c.name}</div>
        </div>
        <span style="font-size:12px;color:var(--t2)">${c.visits} wizyt</span>
      </div>
      <div style="padding:14px">
        <div class="loyalty-dots">${dots}</div>
        <div style="display:inline-block;background:var(--grl);color:#065F46;border:1px solid rgba(45,184,122,.2);font-size:11px;font-weight:600;padding:3px 10px;border-radius:20px;margin-top:10px">${label}</div>
      </div>
    </div>`;
  }).join('');
}

// ─── SMS ───
function renderSMS() {
  const tomorrowAppts = DB.appointments.filter(a => a.date === tomorrow());
  const isPro = SALON_PLAN === 'pro';

  // Naglowek z info o planie
  const planBanner = isPro ? '' : `
    <div style="background:linear-gradient(135deg,#FEF3C7,#FFFBEB);border:1px solid #F59E0B;border-radius:10px;padding:12px 16px;margin-bottom:16px;display:flex;align-items:center;gap:12px">
      <div style="font-size:24px">🔒</div>
      <div>
        <div style="font-size:13px;font-weight:700;color:#92400E">Plan Basic — reczne SMS-y</div>
        <div style="font-size:11px;color:#B45309;margin-top:2px">Kliknij "Wyslij SMS" przy kazdej wizycie. Ulepsz do Pro zeby wyslac automatycznie.</div>
      </div>
      <button onclick="ownerNav('settings');showSettingsSection('s-plan',null)" style="margin-left:auto;background:linear-gradient(135deg,#F59E0B,#D97706);color:white;border:none;border-radius:8px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap">Ulepsz do Pro</button>
    </div>`;

  document.getElementById('sms-tomorrow').innerHTML = planBanner + (tomorrowAppts.length ? tomorrowAppts.map(a => {
    const c = getClient(a.cid);
    const firstName = c?.name?.split(' ')[0];
    const msg = `Czesc ${firstName}! Przypomnienie o wizycie jutro o ${a.time} (${a.svc}). Do zobaczenia! - Termify`;
    return `<div class="list-row" style="flex-wrap:wrap;gap:8px">
      <div class="row-info" style="flex:1">
        <div class="row-name">${c?.name}</div>
        <div class="row-sub">${msg}</div>
      </div>
      ${isPro
        ? `<span class="chip chip-green">Auto ✓</span>`
        : `<button class="btn btn-primary btn-sm" onclick="sendManualSMS('${c?.phone}','${msg.replace(/'/g,"\\'")}',this)">Wyslij SMS</button>`
      }
    </div>`;
  }).join('') : '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak wizyt jutro</div></div>');

  renderSMSHistory();
}

// Prawdziwa historia SMS z bazy (sms_log)
async function renderSMSHistory() {
  const box = document.getElementById('sms-history');
  if (!box) return;
  if (!DB.salon_id) { box.innerHTML = '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak wyslanych SMS-ow</div></div>'; return; }
  const rows = await sb.get('sms_log', `salon_id=eq.${DB.salon_id}&order=created_at.desc&limit=50`);
  if (!rows.length) {
    box.innerHTML = '<div class="list-row"><div class="row-info" style="color:var(--t2)">Brak wyslanych SMS-ow</div></div>';
    return;
  }
  box.innerHTML = rows.map(r => {
    const d = new Date(r.created_at);
    const when = d.toLocaleString('pl-PL', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
    const who = r.client_name || r.phone || '';
    const tag = r.kind === 'auto' ? 'Wyslano (auto)' : 'Wyslano (recznie)';
    return `<div class="list-row">
      <div class="row-info"><div class="row-name">${who} <span style="color:var(--t2);font-weight:400;font-size:11px">${when}</span></div><div class="row-sub">${(r.message||'').replace(/</g,'&lt;')}</div></div>
      <span class="chip chip-green">${tag}</span>
    </div>`;
  }).join('');
}

async function sendManualSMS(phone, msg, btn) {
  btn.textContent = '...';
  btn.disabled = true;
  const ok = await sendSMS(phone, msg, true);
  if (ok) {
    btn.textContent = 'Wyslano ✓';
    btn.style.background = 'var(--gr)';
    toast('SMS wyslany! 📱');
  } else {
    btn.textContent = 'Blad';
    btn.style.background = 'var(--re)';
    btn.disabled = false;
    toast('Blad wysylki SMS');
  }
}

// ─── REVENUE CHART ───
function initRevChart() {
  const el = document.getElementById('rev-chart');
  if (!el) return;
  const months = ['Sty','Lut','Mar','Kwi','Maj','Cze','Lip','Sie','Wrz','Paz','Lis','Gru'];
  const now = new Date();
  const cm = now.getMonth(); const cy = now.getFullYear();
  const mc = months.map((m,i) => DB.appointments.filter(a => a.date?.startsWith(cy+'-'+String(i+1).padStart(2,'0'))).length);
  const mx = Math.max(...mc, 1);
  el.innerHTML = months.slice(0,cm+1).map((m,i) =>
    `<div class="rev-bar-col"><div class="rev-bar ${i===cm?'active-bar':''}" style="height:${Math.max(mc[i]/mx*100,4)}%;background:${i===cm?'var(--grad)':'#F0E4EA'}"></div><div class="rev-bar-label" style="${i===cm?'color:var(--rose);font-weight:700':''}">` + m + `</div></div>`
  ).join('');
  const ap = 150;
  const ma = DB.appointments.filter(a => a.date?.startsWith(cy+'-'+String(cm+1).padStart(2,'0')));
  const ya = DB.appointments.filter(a => a.date?.startsWith(String(cy)));
  const s = (id, val) => { const el = document.getElementById(id); if(el) el.textContent = val; };
  s('rev-month', ma.length*ap+' zl');
  s('rev-month-label', months[cm]+' '+cy);
  s('rev-month-change', ma.length > 0 ? ma.length+' wizyt' : 'brak wizyt');
  s('rev-year', ya.length*ap+' zl');
  s('rev-year-change', ya.length > 0 ? ya.length+' wizyt w roku' : 'brak wizyt');
  s('rev-avg', DB.appointments.length > 0 ? Math.round(ya.length*ap/DB.appointments.length)+' zl' : '0 zl');
  const ar = DB.ratings?.length ? (DB.ratings.reduce((s,r)=>s+r.stars,0)/DB.ratings.length).toFixed(1) : '-';
  s('rev-rating', ar);
  s('rev-rating-change', DB.ratings?.length ? DB.ratings.length+' ocen' : 'brak ocen');
  const rs = document.getElementById('rev-current-amount'); if(rs) rs.textContent = ma.length*ap+' zl';

  // Top usługi
  const topEl = document.getElementById('rev-top-services');
  if (topEl && DB.appointments.length > 0) {
    const svcMap = {};
    DB.appointments.forEach(a => {
      if (!svcMap[a.svc]) svcMap[a.svc] = 0;
      svcMap[a.svc]++;
    });
    const sorted = Object.entries(svcMap).sort((a,b) => b[1]-a[1]).slice(0,4);
    const icons = {'Manicure':'💅','Pedicure':'🦶','Rzesy':'👁️','Brwi':'✨','Strzyzenie':'✂️','Farbowanie':'🎨','Masaz':'🧖'};
    topEl.innerHTML = sorted.map(([svc,count]) => {
      const icon = Object.keys(icons).find(k => svc.includes(k)) ? icons[Object.keys(icons).find(k => svc.includes(k))] : '💅';
      return `<div class="list-row"><span style="font-size:20px">${icon}</span><div class="row-info"><div class="row-name">${svc}</div><div class="row-sub">${count} wizyt</div></div><span style="font-size:13px;font-weight:700">${count*ap} zl</span></div>`;
    }).join('');
  }
}

// ─── CHAT ───
async function renderChatThreads() {
  const el = document.getElementById('chat-threads');
  if (!el) return;
  const sid = currentSalon?.id || DB.salonId || window.SALON_ID;
  if (!sid) { el.innerHTML = '<div style="padding:16px;color:var(--t2);font-size:13px">Brak salonu.</div>'; return; }

  el.innerHTML = '<div style="padding:16px;color:var(--t2);font-size:13px">Ładowanie rozmów...</div>';
  let msgs = [];
  try {
    msgs = await sb.get('messages', `salon_id=eq.${sid}&order=created_at.desc`);
  } catch(e) { console.warn('salon chat load', e.message); }

  // Zgrupuj po client_id — ostatnia wiadomosc + licznik
  const byClient = {};
  msgs.forEach(m => {
    if (!byClient[m.client_id]) byClient[m.client_id] = { last: m, count: 0 };
    byClient[m.client_id].count++;
  });
  const clientIds = Object.keys(byClient);

  // Dociagnij imiona klientek z profiles
  DB.clientNames = DB.clientNames || {};
  const missing = clientIds.filter(id => !DB.clientNames[id]);
  if (missing.length) {
    try {
      const inList = '(' + missing.join(',') + ')';
      const profs = await sb.get('profiles', `id=in.${inList}&select=id,full_name`);
      (profs||[]).forEach(p => { DB.clientNames[p.id] = p.full_name || 'Klientka'; });
    } catch(e) { console.warn('client names', e.message); }
  }

  // Dociagnij znaczniki odczytu (kiedy salon ostatnio czytal kazda rozmowe)
  const reads = {};
  try {
    const r = await sb.get('chat_reads', `salon_id=eq.${sid}&select=client_id,last_read_at`);
    (r||[]).forEach(x => { reads[x.client_id] = x.last_read_at; });
  } catch(e) { console.warn('reads', e.message); }

  // Policz nieodczytane per rozmowa: wiadomosci klientki nowsze niz last_read_at
  let totalUnread = 0;
  clientIds.forEach(cid => {
    const lastRead = reads[cid] ? new Date(reads[cid]).getTime() : 0;
    const unread = msgs.filter(m =>
      m.client_id === cid &&
      m.direction === 'client' &&
      new Date(m.created_at).getTime() > lastRead
    ).length;
    byClient[cid].unread = unread;
    totalUnread += unread;
  });
  DB.chatUnreadTotal = totalUnread;
  updateChatBadge();

  if (!clientIds.length) {
    el.innerHTML = '<div style="padding:24px 16px;color:var(--t2);font-size:13px;text-align:center">Brak rozmów. Gdy klientka napisze do salonu, pojawi się tutaj.</div>';
    const main = document.getElementById('chat-main');
    if (main) main.innerHTML = '<div class="chat-empty"><div style="font-size:40px">💬</div><div style="font-size:14px;font-weight:500">Wybierz rozmowę</div></div>';
    return;
  }

  // Sortuj: nieodczytane na gore, potem wg czasu ostatniej wiadomosci
  clientIds.sort((a,b) => {
    if ((byClient[b].unread>0) !== (byClient[a].unread>0)) return byClient[b].unread - byClient[a].unread;
    return new Date(byClient[b].last.created_at) - new Date(byClient[a].last.created_at);
  });

  el.innerHTML = clientIds.map(cid => {
    const { last, unread } = byClient[cid];
    const name = DB.clientNames?.[cid] || 'Klientka';
    const inits = name.trim().slice(0,2).toUpperCase();
    const time = last.created_at ? new Date(last.created_at).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}) : '';
    const isUnread = unread > 0;
    return `<div class="chat-thread ${DB.activeChatClient == cid ? 'active' : ''}" onclick="openChatThread('${cid}')">
      <div class="thread-av" style="${isUnread?'background:var(--rose);color:white':''}">${inits}</div>
      <div class="thread-info">
        <div class="thread-name" style="${isUnread?'font-weight:800':''}">${name}</div>
        <div class="thread-preview" style="${isUnread?'color:var(--t);font-weight:600':''}">${(last.direction==='client'?'':last.direction==='ai'?'🤖 ':'Ty: ')}${(last.content||'').slice(0,40)}</div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
        <div class="thread-time">${time}</div>
        ${isUnread?`<div style="background:var(--rose);color:white;font-size:11px;font-weight:700;min-width:18px;height:18px;border-radius:9px;display:flex;align-items:center;justify-content:center;padding:0 5px">${unread}</div>`:''}
      </div>
    </div>`;
  }).join('');

  if (!DB.activeChatClient) {
    const main = document.getElementById('chat-main');
    if (main) main.innerHTML = '<div class="chat-empty"><div style="font-size:40px">💬</div><div style="font-size:14px;font-weight:500">Wybierz rozmowę</div></div>';
  }
}

// Aktualizuj plakietke z liczba nieodczytanych na zakladce Czat/Wiadomosci
function updateChatBadge() {
  const n = DB.chatUnreadTotal || 0;

  // Desktop: wstrzyknij/zaktualizuj badge w pozycji nawigacji "Wiadomosci"
  const navChat = document.querySelector('.sidebar-nav [data-panel="chat"]');
  if (navChat) {
    let badge = navChat.querySelector('.nav-badge');
    if (n > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'nav-badge';
        badge.id = 'chat-badge';
        navChat.appendChild(badge);
      }
      badge.textContent = n;
      badge.style.display = '';
    } else if (badge) {
      badge.style.display = 'none';
    }
  }

  // Mobile: badge w dolnej nawigacji
  const mob = document.getElementById('mob-chat-badge');
  if (mob) {
    mob.textContent = n > 0 ? n : '';
    mob.style.display = n > 0 ? '' : 'none';
  }
}

// Oznacz rozmowe jako przeczytana (zapisz last_read_at = teraz)
async function markChatRead(clientId) {
  const sid = currentSalon?.id || DB.salonId || window.SALON_ID;
  if (!sid || !clientId) return;
  try {
    await TermifyCore.fetchWithTimeout(`${SUPABASE_URL}/rest/v1/chat_reads`, {
      method: 'POST',
      headers: {
        ...sb.h,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      },
      body: JSON.stringify({ salon_id: sid, client_id: clientId, last_read_at: new Date().toISOString() })
    });
  } catch(e) { console.warn('markChatRead', e.message); }
}

async function openChatThread(clientId) {
  DB.activeChatClient = clientId;
  const sid = currentSalon?.id || DB.salonId || window.SALON_ID;
  await markChatRead(clientId);
  renderChatThreads();

  const main = document.getElementById('chat-main');
  if (!main) return;

  let msgs = [];
  try {
    msgs = await sb.get('messages', `salon_id=eq.${sid}&client_id=eq.${clientId}&order=created_at.asc`);
  } catch(e) { console.warn(e.message); }
  DB.activeChatMsgs = msgs;

  const name = DB.clientNames?.[clientId] || 'Klientka';
  main.innerHTML = `
    <div class="chat-topbar">
      <div class="av" style="width:34px;height:34px;font-size:12px">${name.trim().slice(0,2).toUpperCase()}</div>
      <div style="flex:1"><div class="chat-topbar-name">${name}</div><div class="chat-topbar-status">🤖 AI odpowiada automatycznie</div></div>
    </div>
    <div class="chat-messages" id="chat-messages"></div>
    <div class="chat-input-row">
      <textarea class="chat-input" id="chat-input" placeholder="Napisz jako salon (wyłącza AI w tej wiadomości)..." rows="1"
        onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendChatMessage()}"
        oninput="this.style.height='auto';this.style.height=Math.min(this.scrollHeight,100)+'px'"></textarea>
      <button class="chat-send" onclick="sendChatMessage()">&#10148;</button>
    </div>
  `;
  renderChatMessages();
}

function renderChatMessages() {
  const el = document.getElementById('chat-messages');
  if (!el) return;
  const msgs = DB.activeChatMsgs || [];
  el.innerHTML = msgs.map(m => {
    // klientka = po lewej (in), salon/ai = po prawej (out)
    const side = m.direction === 'client' ? 'in' : 'out';
    const tag = m.direction === 'ai' ? '<span style="font-size:10px;opacity:.6">🤖 AI</span> ' : '';
    const time = m.created_at ? new Date(m.created_at).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}) : '';
    return `<div class="msg ${side}">
      <div class="msg-bubble">${tag}${(m.content||'').replace(/</g,'&lt;')}</div>
      <div class="msg-time">${time}</div>
    </div>`;
  }).join('');
  el.scrollTop = el.scrollHeight;
}

async function sendChatMessage() {
  const inp = document.getElementById('chat-input');
  const text = inp?.value.trim();
  if (!text || !DB.activeChatClient) return;
  const sid = currentSalon?.id || DB.salonId || window.SALON_ID;
  inp.value = '';
  inp.style.height = 'auto';

  // Zapisz wiadomosc salonu do bazy
  try {
    await sb.post('messages', { salon_id: sid, client_id: DB.activeChatClient, direction: 'salon', content: text });
    DB.activeChatMsgs = DB.activeChatMsgs || [];
    DB.activeChatMsgs.push({ direction:'salon', content:text, created_at:new Date().toISOString() });
    renderChatMessages();
    renderChatThreads();
  } catch(e) {
    inp.value = text;
    toast('Nie udało się wysłać wiadomości. Treść została zachowana.');
  }
}


// ─── SETTINGS ───
function showSettingsSection(sectionId, el) {
  document.querySelectorAll('.settings-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.settings-nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(sectionId).classList.add('active');
  if (el) el.classList.add('active');
  if (sectionId === 's-profil') loadProfile();
  if (sectionId === 's-salon') populateSalonSettings();
}

function handlePhotoUpload(input) {
  if (!input.files?.[0]) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = document.getElementById('profile-img');
    img.src = e.target.result;
    img.style.display = 'block';
    document.getElementById('profile-initials').style.display = 'none';
    const sbAv = document.getElementById('sb-av');
    sbAv.innerHTML = `<img src="${e.target.result}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
    toast('Zdjecie zaktualizowane!');
  };
  reader.readAsDataURL(input.files[0]);
}

function removePhoto() {
  document.getElementById('profile-img').style.display = 'none';
  document.getElementById('profile-img').src = '';
  document.getElementById('profile-initials').style.display = 'block';
  document.getElementById('sb-av').innerHTML = '<span id="sb-av-txt">MK</span>';
  toast('Zdjecie usuniete.');
}


function setTheme(theme, el) {
  document.querySelectorAll('.theme-option').forEach(o => o.classList.remove('selected'));
  if (el) el.classList.add('selected');

  // Usuń stare klasy motywu
  document.body.classList.remove('theme-dark', 'theme-purple', 'theme-light');

  const root = document.documentElement;
  root.removeAttribute('style');

  if (theme === 'dark') {
    document.body.classList.add('theme-dark');
    root.style.cssText = [
      '--cream:#0F0A0D',
      '--wh:#1A1118',
      '--sand:#221620',
      '--bd:#2E1F28',
      '--bd2:#3D2535',
      '--t:#F5E8EE',
      '--t2:#9A7A88',
      '--t3:#5A3F4A',
      '--blush:#2D1520',
      '--blush2:#3D1E2A',
      '--aml:#2D1A0A',
      '--grl:#0A1F14',
      '--pul:#1A0F2D',
      '--rel:#2D0A0A',
    ].join(';');
    // Wymuś tło na body i głównych kontenerach
    document.body.style.background = '#0F0A0D';
    document.getElementById('s-owner').style.background = '#0F0A0D';
  } else if (theme === 'purple') {
    document.body.classList.add('theme-purple');
    root.style.cssText = [
      '--cream:#150F30',
      '--wh:#1E1540',
      '--sand:#2A1F50',
      '--bd:#3D2D70',
      '--bd2:#4A3A80',
      '--t:#F0EAFF',
      '--t2:#9A88C0',
      '--t3:#5A4A80',
      '--blush:#2D1A50',
      '--blush2:#3D2A60',
      '--aml:#2D1A0A',
      '--grl:#0A1A20',
      '--pul:#1A0F35',
      '--rel:#2D0A20',
    ].join(';');
    document.body.style.background = '#150F30';
    document.getElementById('s-owner').style.background = '#150F30';
  } else {
    // Jasny motyw
    document.body.style.background = '#F0F0F0';
    const ownerEl = document.getElementById('s-owner');
    if (ownerEl) ownerEl.style.background = '#F0F0F0';
  }

  // Zapisz motyw
  localStorage.setItem('rezivo_theme', theme);
  toast('Motyw zmieniony!');
}

function setAccentColor(el, c1, c2) {
  document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('selected'));
  el.classList.add('selected');
  document.documentElement.style.setProperty('--rose', c1);
  document.documentElement.style.setProperty('--mauve', c2);
  document.documentElement.style.setProperty('--grad', `linear-gradient(135deg,${c1},${c2})`);
  // Sync branding pickers
  const bp = document.getElementById('brand-primary');
  const bs = document.getElementById('brand-secondary');
  if (bp) { bp.value = c1; document.getElementById('brand-primary-hex').value = c1; }
  if (bs) { bs.value = c2; document.getElementById('brand-secondary-hex').value = c2; }
  updateBrandingPreview(c1, c2);
  toast('Kolor akcentu zmieniony!');
}

function updateBranding() {
  const c1 = document.getElementById('brand-primary')?.value || '#522F1C';
  const c2 = document.getElementById('brand-secondary')?.value || '#8B6F5C';
  document.getElementById('brand-primary-hex').value = c1;
  document.getElementById('brand-secondary-hex').value = c2;
  updateBrandingPreview(c1, c2);
}

function syncColorFromHex(id) {
  const hex = document.getElementById(id + '-hex')?.value;
  if (hex && /^#[0-9A-Fa-f]{6}$/.test(hex)) {
    document.getElementById(id).value = hex;
    updateBranding();
  }
}

function updateBrandingPreview(c1, c2) {
  const preview = document.getElementById('brand-preview');
  if (preview) preview.style.background = `linear-gradient(135deg,${c1},${c2})`;
}

function applyBranding() {
  const c1 = document.getElementById('brand-primary')?.value || '#522F1C';
  const c2 = document.getElementById('brand-secondary')?.value || '#8B6F5C';
  document.documentElement.style.setProperty('--rose', c1);
  document.documentElement.style.setProperty('--mauve', c2);
  document.documentElement.style.setProperty('--grad', `linear-gradient(135deg,${c1},${c2})`);
  document.documentElement.style.setProperty('--blush', c1 + '18');
  localStorage.setItem('termify_brand_c1', c1);
  localStorage.setItem('termify_brand_c2', c2);
  toast('Branding zastosowany! 🎨');
}

// Wczytaj zapisany branding
(function loadBranding() {
  const c1 = localStorage.getItem('termify_brand_c1');
  const c2 = localStorage.getItem('termify_brand_c2');
  if (c1 && c2) {
    document.documentElement.style.setProperty('--rose', c1);
    document.documentElement.style.setProperty('--mauve', c2);
    document.documentElement.style.setProperty('--grad', `linear-gradient(135deg,${c1},${c2})`);
  }
})();



// ─── MODALS ───
function openModal(id) {
  if (id === 'modal-appt') {
    const empSel = document.getElementById('appt-employee');
    if (empSel) empSel.innerHTML = DB.employees.filter(e=>e.active).map(e =>
      `<option value="${e.id}">${e.name}${e.role==='owner'?' (właścicielka)':''}</option>`
    ).join('') || '<option value="">Brak pracownikow — dodaj w Pracownicy</option>';
    const sel = document.getElementById('appt-client');
    if (sel) sel.innerHTML = '<option value="">Wybierz klientke...</option>' +
      DB.clients.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
    const svcSel = document.getElementById('appt-service');
    if (svcSel) {
      const list = DB.services || [];
      svcSel.innerHTML = list.length
        ? list.map(s => `<option value="${s.name}">${s.name}${s.price ? ' — ' + s.price : ''}</option>`).join('')
        : '<option value="">Brak usług — dodaj w Ustawieniach</option>';
    }
    const dateEl = document.getElementById('appt-date');
    if (dateEl) dateEl.value = today();
  }
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

async function saveAppointment(skipBlacklistCheck) {
  const eidRaw = document.getElementById('appt-employee').value;
  const cid = parseInt(document.getElementById('appt-client').value);
  const svc = document.getElementById('appt-service').value;
  const date = document.getElementById('appt-date').value;
  const time = document.getElementById('appt-time').value;
  if (!cid || !svc || !date || !time) { toast('Uzupełnij klienta, usługę i termin.'); return; }
  if (!DB.salon_id) { toast('Najpierw skonfiguruj salon.'); return; }
  if (!TermifyCore.validateBooking(date, time)) { toast('Wybierz poprawny przyszły termin.'); return; }

  // Ostrzezenie: klient na czarnej liscie (tylko przy recznym zapisie)
  const clientCheck = getClient(cid);
  if (!skipBlacklistCheck && clientCheck?.status === 'blacklist') {
    const html = `
      <div style="font-size:34px;text-align:center;margin-bottom:10px">⚠️</div>
      <div style="font-family:-apple-system,Inter,sans-serif;font-size:19px;font-weight:600;text-align:center;margin-bottom:8px">Klient na czarnej liście</div>
      <div style="font-size:13.5px;color:var(--t2);text-align:center;margin-bottom:20px;line-height:1.5"><b>${clientCheck.name}</b> jest na czarnej liście. Czy na pewno chcesz zapisać tę wizytę bez zadatku?</div>
      <div style="display:flex;gap:10px">
        <button onclick="closeSimpleModal()" style="flex:1;padding:12px;border:1.5px solid var(--bd);border-radius:100px;background:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Anuluj</button>
        <button onclick="closeSimpleModal();saveAppointment(true)" style="flex:1;padding:12px;border:none;border-radius:100px;background:#C0392B;color:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Zapisz mimo to</button>
      </div>
    `;
    showSimpleModal(html);
    return;
  }

  // employee_id musi byc UUID; lokalne id (1,2,3) traktujemy jako brak
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eidRaw);
  const employeeId = isUuid ? eidRaw : DB.employees.find(e => String(e.id) === eidRaw)?.supabase_id || null;
  const newAppt = { id: DB.nextId++, cid, svc, date, time, status: 'confirmed', eid: eidRaw || null };
  if (DB.salon_id) {
    const client = getClient(cid);
    if (!client?.supabase_id) {
      toast('Ten klient nie jest jeszcze zapisany w bazie — dodaj go ponownie.');
      return;
    }
    try {
      const saved = await sb.post('appointments', { salon_id: DB.salon_id, client_id: client.supabase_id, service: svc, date, time, status: 'confirmed', employee_id: employeeId });
      if (saved) newAppt.supabase_id = saved.id;
    } catch (e) {
      toast('Nie udalo sie zapisac wizyty: ' + e.message);
      return; // nie udajemy sukcesu
    }
  }
  DB.appointments.push(newAppt);
  closeModal('modal-appt');
  initOwnerDashboard();
  renderCalendar();
  renderSMS();
  toast('Wizyta zapisana!');
}

async function saveClient() {
  const fn = document.getElementById('client-fn').value.trim();
  const phone = TermifyCore.normalizePhone(document.getElementById('client-phone').value);
  if (!fn || !phone) { toast('Imie i telefon sa wymagane!'); return; }
  if (!DB.salon_id) { toast('Najpierw skonfiguruj salon.'); return; }
  TermifyCore.normalizePhone(phone);
  const ln = document.getElementById('client-ln').value.trim();
  const name = `${fn} ${ln}`.trim();
  const note = document.getElementById('client-note').value;
  const newClient = { id: DB.nextId++, name, phone, visits: 0, note };
  // Zapisz do Supabase jesli jest salon_id
  if (DB.salon_id) {
    try {
      const saved = await sb.post('clients', { salon_id: DB.salon_id, name, phone, email: document.getElementById('client-email').value, note });
      if (saved) newClient.supabase_id = saved.id;
    } catch (e) {
      toast('Nie udalo sie zapisac klienta: ' + e.message);
      return; // nie udajemy sukcesu, nie dodajemy lokalnie
    }
  }
  DB.clients.push(newClient);
  closeModal('modal-client');
  renderClients('');
  initOwnerDashboard();
  renderLoyalty();
  toast(`${fn} dodany do bazy!`);
}

async function submitBookingRequest() {
  const name = (document.getElementById('booking-name')?.value || '').trim();
  const phone = TermifyCore.normalizePhone(document.getElementById('booking-phone')?.value || '');
  if (!name || !phone) { toast('Podaj imię i numer telefonu'); return; }
  if (!DB.selSvc || !DB.selDate || !DB.selTime) { toast('Uzupełnij usługę, datę i godzinę'); return; }

  const salon = DB.activeSalon;
  const salonId = salon?.supabase_id || salon?.id;
  if (!salonId) { toast('Wybierz salon.'); return; }
  if (DB.staffBooking ? !DB.assignedEmployee || !(new Date(DB.selectedSlot?.starts_at).getTime() > Date.now()) : !TermifyCore.validateBooking(DB.selDate, DB.selTime)) { toast('Wybierz dostępny przyszły termin.'); return; }
  const bookingSnapshot = { service: DB.selSvc, date: DB.selDate, time: DB.selTime, employee: DB.assignedEmployee, salon: DB.activeSalon };
  const bookingUnchanged = () => DB.selSvc === bookingSnapshot.service && DB.selDate === bookingSnapshot.date && DB.selTime === bookingSnapshot.time && DB.assignedEmployee === bookingSnapshot.employee && DB.activeSalon === bookingSnapshot.salon;
  // Only the server/salon may confirm availability.
  let needsApproval = true;

  // BRAMKA ZAUFANIA — sprawdz status + liczbe wizyt + ustawienie salonu
  let clientStatus = 'neutral', clientVisits = 0, requireDeposit = true;
  try {
    const chk = await TermifyCore.fetchWithTimeout('/ai.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ check_status: true, salon_id: salonId, phone: phone })
    });
    if (!chk.ok) throw new Error('Nie udało się sprawdzić zasad rezerwacji.');
    const cd = await chk.json();
    if (!cd || cd.error || !['neutral', 'trusted', 'blacklist'].includes(cd.status)) throw new Error('Nieprawidłowa odpowiedź serwera.');
    if (cd) {
      clientStatus = cd.status || 'neutral';
      clientVisits = cd.visits || 0;
      if (cd.require_deposit === false) requireDeposit = false;
    }
  } catch(e) { toast('Nie udało się sprawdzić zasad salonu. Spróbuj ponownie.'); return; }

  const TRUST_THRESHOLD = 4; // tyle zrealizowanych wizyt = zaufany (bez zadatku)

  // 1. CZARNA LISTA = całkowity ban (zawsze, niezaleznie od ustawien)
  if (clientStatus === 'blacklist') {
    const html = `
      <div style="font-size:34px;text-align:center;margin-bottom:10px">🚫</div>
      <div style="font-family:-apple-system,Inter,sans-serif;font-size:19px;font-weight:600;text-align:center;margin-bottom:8px">Rezerwacja niemożliwa</div>
      <div style="font-size:13.5px;color:var(--t2);text-align:center;margin-bottom:20px;line-height:1.5">Nie możemy przyjąć tej rezerwacji online. W razie pytań prosimy o kontakt telefoniczny z salonem.</div>
      <button onclick="closeSimpleModal()" style="width:100%;padding:13px;border:none;border-radius:100px;background:#522F1C;color:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Rozumiem</button>
    `;
    showSimpleModal(html);
    return; // NIE zapisuje rezerwacji wcale
  }

  // 2. NOWY KLIENT (<4 wizyt) = wymaga zadatku — TYLKO jesli salon to wlaczyl
  let bookingStatus = needsApproval ? 'pending' : 'confirmed';
  let bookingNote = DB.staffBooking ? 'Pracownik: ' + bookingEmployeeName() : (DB.selEmp ? 'Preferowany pracownik: ' + (DB.employees.find(e => e.id === DB.selEmp)?.name || '') : '');
  const isNewClient = requireDeposit && clientStatus !== 'trusted' && clientVisits < TRUST_THRESHOLD;
  if (isNewClient) {
    bookingStatus = 'awaiting_deposit';
    bookingNote += ` Nowy klient (${clientVisits} wizyt) — wymagany zadatek`;
  }
  // 3. ZAUFANY / salon wylaczyl zadatki = rezerwuje normalnie



  if (!bookingUnchanged()) return;
  if (DB.staffBooking ? !(new Date(DB.selectedSlot?.starts_at).getTime() > Date.now()) : !TermifyCore.validateBooking(DB.selDate, DB.selTime)) {
    toast('Wybrana godzina już minęła. Wybierz późniejszy termin.');
    return;
  }
  // Zapis do bazy — pending_bookings. Rezerwacja z linka idzie JAKO ANON
  try {
    if (DB.staffBooking) {
      const result = await sb._req('POST', 'rpc/create_staff_booking', { body: {
        p_salon: salonId, p_service: DB.selSvc.id, p_employee: DB.assignedEmployee,
        p_date: DB.selDate, p_time: DB.selTime, p_name: name, p_phone: phone,
        p_status: bookingStatus, p_note: bookingNote
      } });
      if (!result?.id) throw new Error('Serwer nie potwierdził zapisu.');
      if (!bookingUnchanged()) { toast('Prośba o rezerwację została zapisana.'); return; }
      DB.pending.push({ id: result.id, supabase_id: result.id, name, phone,
        svc: DB.selSvc.name, date: DB.selDate, time: DB.selTime,
        employee_id: DB.assignedEmployee, note: bookingNote, status: bookingStatus });
    } else {
    const res = await TermifyCore.fetchWithTimeout(`${SUPABASE_URL}/rest/v1/pending_bookings`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON,
        'Authorization': 'Bearer ' + SUPABASE_ANON,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        salon_id: salonId,
        client_name: name,
        client_phone: phone,
        service: DB.selSvc.name,
        date: DB.selDate,
        time: DB.selTime,
        status: bookingStatus,
        note: bookingNote
      })
    });
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { const e = await res.json(); msg = e.message || msg; } catch(_) {}
      throw new Error(msg);
    }
    }
  } catch (e) {
    toast('Nie udało się wysłać prośby: ' + e.message);
    return;
  }

  // Czarna lista juz zwrocila wczesniej (ban) — tu nie dochodzi

  if (isNewClient) {
    // Nowy klient — wymagany zadatek
    const html = `
      <div style="font-size:34px;text-align:center;margin-bottom:10px">💳</div>
      <div style="font-family:-apple-system,Inter,sans-serif;font-size:19px;font-weight:600;text-align:center;margin-bottom:8px">Prośba przyjęta — wymagany zadatek</div>
      <div style="font-size:13.5px;color:var(--t2);text-align:center;margin-bottom:20px;line-height:1.5">Przy pierwszych wizytach salon prosi o zadatek. Skontaktujemy się z Tobą, aby potwierdzić rezerwację i ustalić szczegóły.</div>
      <button onclick="closeSimpleModal()" style="width:100%;padding:13px;border:none;border-radius:100px;background:#522F1C;color:white;font-size:14px;font-weight:600;cursor:pointer;font-family:Inter,sans-serif">Rozumiem</button>
    `;
    showSimpleModal(html);
  } else if (needsApproval) {
    toast('Prośba wysłana! Czekaj na potwierdzenie od salonu.');
  } else {
    toast('Rezerwacja potwierdzona! Do zobaczenia! 🎉');
  }

  const mobileBooking = DB.staffBooking;
  DB.selSvc = null; DB.selDate = null; DB.selTime = null; DB.selEmp = null;
  DB.staffBooking = false;
  DB.assignedEmployee = null;
  if (mobileBooking) clientTab('visits');
  else setClientLeftTab('visits', null);
}

// ─── CLIENT APP ───
const CLIENT_PANELS = {};

// ─── CLIENT APP ───

function setClientLeftTab(tab, el) {
  activeClientTab = tab;
  document.querySelectorAll(".client-left-tab").forEach(b => {
    b.style.background = "none";
    b.style.color = "var(--t2)";
    b.style.fontWeight = "500";
  });
  if (!el) {
    const map = {"salons":0,"visits":1,"chat":2,"profile":3};
    const tabs = document.querySelectorAll(".client-left-tab");
    el = tabs[map[tab]];
  }
  if (el) {
    el.style.background = "var(--blush)";
    el.style.color = "var(--rose)";
    el.style.fontWeight = "600";
  }
  const leftEl = document.getElementById("client-left-content");
  const rightEl = document.getElementById("client-right-content");
  if (!leftEl) return;
  if (tab === "salons") {
    renderClientSalonList(leftEl);
    renderClientSalonDetail(rightEl, DB.activeSalon || (window.REAL_SALONS && window.REAL_SALONS[0]) || null);
  } else if (tab === "visits") {
    renderClientVisitsLeft(leftEl);
    if (rightEl) rightEl.innerHTML = "<div style=\"display:flex;align-items:center;justify-content:center;height:100%;flex-direction:column;gap:12px;color:var(--t3)\"><div style=\"font-size:48px\">📅</div><div style=\"font-size:14px;font-weight:500\">Wybierz wizytę</div></div>";
  } else if (tab === "chat") {
    renderClientChatLeft(leftEl);
    renderClientChatRight(rightEl);
  } else if (tab === "profile") {
    renderClientProfileLeft(leftEl);
    if (rightEl) rightEl.innerHTML = "<div style=\"display:flex;align-items:center;justify-content:center;height:100%;flex-direction:column;gap:12px;color:var(--t3)\"><div style=\"font-size:48px\">👤</div><div style=\"font-size:14px;font-weight:500\">Twój profil</div></div>";
  }
}

function clientNav(panel, el) {
  const tab = panel === 'home' ? 'salons' : panel;
  const tabEl = document.querySelector(`.client-left-tab[onclick*="${tab}"]`);
  setClientLeftTab(tab, tabEl);
}

function renderClientPanel(panel) { clientNav(panel, null); }

function renderClientSalonList(el) {
  const filters = ['Wszystkie','Manicure','Pedicure','Rzesy','Brwi','Barber','Fryzjer'];
  el.innerHTML = `
    <div style="padding:12px 14px;border-bottom:1px solid var(--bd);position:sticky;top:0;background:var(--wh);z-index:5">
      <div class="search-input-wrap" style="margin-bottom:10px">
        <span style="font-size:15px;color:var(--t3)">🔍</span>
        <input placeholder="Szukaj salonu..." oninput="filterClientSalons(this.value)" style="border:none;background:none;outline:none;font-size:13px;font-family:'Inter',sans-serif;color:var(--t);flex:1">
      </div>
      <div class="filter-pills" style="padding:0">
        ${filters.map(f=>`<div class="filter-pill ${DB.activeFilter===f?'active':''}" onclick="setClientFilter('${f}',this)">${f}</div>`).join('')}
      </div>
    </div>
    <div id="salon-list-items">${renderSalonListItems(SALONS)}</div>`;
}

function renderSalonListItems(salons) {
  return salons.map(s=>`
    <div onclick="openSalonDetail(${s.id})" style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid var(--bd);cursor:pointer;transition:background .1s;background:${DB.activeSalon?.id===s.id?'var(--blush)':'var(--wh)'}">
      <div style="width:50px;height:50px;border-radius:10px;background:#F0F0F0;display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0">${s.emoji}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:700;color:var(--t)">${s.name}</div>
        <div style="font-size:11px;color:var(--t2);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.type}</div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:3px">
          <span style="font-size:11px;font-weight:600">⭐ ${s.rating}</span>
          <span style="font-size:10px;color:var(--t3)">(${s.reviews})</span>
          <span style="font-size:10px;font-weight:600;color:${s.open?'var(--gr)':'var(--t3)'}">${s.open == null ? 'Sprawdź godziny' : (s.open?'● Otwarte':'Zamknięte')}</span>
        </div>
      </div>
    </div>`).join('');
}

async function openSalonDetail(id) {
  const source = (window.REAL_SALONS?.length ? window.REAL_SALONS : (typeof SALONS !== 'undefined' ? SALONS : []));
  DB.activeSalon = source.find(s=>s.id===id);
  DB.selSvc = null; DB.selDate = null; DB.selTime = null;
  const listEl = document.getElementById('salon-list-items');
  if (listEl) listEl.innerHTML = renderSalonListItems(source);
  if (!DB.activeSalon) return;
  await loadSalonCatalog(DB.activeSalon);
  renderClientSalonDetail(document.getElementById('client-right-content'), DB.activeSalon);
}

function renderClientSalonDetail(el, salon) {
  if (!el || !salon) return;
  const svcs = DB.services || [];
  el.innerHTML = `
    <div style="height:200px;background:linear-gradient(135deg,#1a1a1a,#333);display:flex;align-items:flex-end;position:relative;flex-shrink:0;overflow:hidden">
      <div style="position:absolute;top:10px;right:20px;font-size:90px;opacity:.1">${salon.emoji}</div>
      <div style="padding:20px 24px;color:white;z-index:1;width:100%">
        <div style="font-size:24px;font-weight:700;letter-spacing:-.3px">${salon.name}</div>
        <div style="font-size:13px;opacity:.7;margin-top:4px">${salon.addr}</div>
        <div style="display:flex;align-items:center;gap:10px;margin-top:8px">
          <span style="background:var(--gr);color:white;font-size:11px;font-weight:700;padding:3px 10px;border-radius:20px">${salon.open == null ? 'Sprawdź godziny' : (salon.open?'Otwarte':'Zamknięte')}</span>
          <span style="font-size:12px;color:rgba(255,255,255,.8);font-weight:600">⭐ ${salon.rating} · ${salon.reviews} opinii</span>
        </div>
      </div>
    </div>
    <div style="display:flex;gap:8px;padding:14px 24px;border-bottom:1px solid var(--bd)">
      <button class="btn btn-ghost btn-sm" onclick="contactSalon()">📞 Zadzwoń</button>
      <button class="btn btn-ghost btn-sm" onclick="openSalonMap()">📍 Mapa</button>
      <button class="btn btn-ghost btn-sm" onclick="toast('Opinie...')">⭐ Opinie</button>
      <button class="btn btn-primary" style="margin-left:auto" onclick="openBookingView()">Zarezerwuj</button>
    </div>
    <div style="padding:20px 24px;max-width:800px">
      <div style="font-size:17px;font-weight:700;margin-bottom:16px">Usługi</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        ${svcs.map((svc,i)=>`
          <div style="display:flex;align-items:center;gap:12px;padding:14px;border:1.5px solid var(--bd);border-radius:11px;cursor:pointer;transition:all .15s" onclick="openBookingViewWithSvc(${i})" onmouseover="this.style.borderColor='var(--rose)';this.style.background='#FFF5F7'" onmouseout="this.style.borderColor='var(--bd)';this.style.background='var(--wh)'">
            <div style="width:42px;height:42px;border-radius:9px;background:var(--sand);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0">${svc.icon}</div>
            <div style="flex:1">
              <div style="font-size:13px;font-weight:600">${svc.name}</div>
              <div style="font-size:11px;color:var(--t2)">${svc.dur}</div>
              <div style="font-size:13px;font-weight:700;color:var(--rose);margin-top:2px">${svc.price}</div>
            </div>
          </div>`).join('')}
      </div>
    </div>`;
}

function openBookingView() {
  DB.staffBooking = false;
  DB.selSvc = null; DB.selDate = null; DB.selTime = null;
  renderClientBookRight(document.getElementById('client-right-content'));
}

function openBookingViewWithSvc(i) {
  DB.staffBooking = false;
  const svcs = DB.services || [];
  DB.selSvc = svcs[i]; DB.selDate = null; DB.selTime = null;
  renderClientBookRight(document.getElementById('client-right-content'));
}

function renderClientBookRight(el) {
  if (!el) return;
  const svcs = DB.services || [];
  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid var(--bd);position:sticky;top:0;background:var(--wh);z-index:5">
      <button onclick="renderClientSalonDetail(document.getElementById('client-right-content'),DB.activeSalon)" style="background:var(--sand);border:1px solid var(--bd);border-radius:8px;padding:6px 14px;font-size:16px;cursor:pointer;color:var(--t2)">‹</button>
      <div><div style="font-size:14px;font-weight:700">${DB.activeSalon.name}</div><div style="font-size:11px;color:var(--t2)">${DB.selSvc?DB.selSvc.name:'Wybierz usługę'}</div></div>
    </div>
    <div style="padding:20px 24px;max-width:700px">
      <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--t2);margin-bottom:12px">Wybierz usługę</div>
      ${svcs.map((svc,i)=>`
        <div class="svc-item ${DB.selSvc?.name===svc.name?'selected':''}" onclick="selectClientSvcByIndex(${i})" style="margin-bottom:8px">
          <div class="svc-icon">${svc.icon}</div>
          <div style="flex:1"><div class="svc-name">${svc.name}</div><div class="svc-dur">${svc.dur}</div></div>
          <div class="svc-price">${svc.price}</div>
          <div class="svc-check-icon">✓</div>
        </div>`).join('')}
      ${DB.selSvc?`
      <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--t2);margin:20px 0 12px">Wybierz pracownicę</div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:4px">
        <div onclick="selectClientEmp(null)" style="display:flex;align-items:center;gap:12px;padding:12px 14px;border:1.5px solid ${DB.selEmp===null?'var(--rose)':'var(--bd)'};border-radius:10px;cursor:pointer;background:${DB.selEmp===null?'var(--blush)':'var(--wh)'}">
          <div style="width:38px;height:38px;border-radius:50%;background:#ddd;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0">🎲</div>
          <div style="flex:1"><div style="font-size:13px;font-weight:600;color:var(--t)">Bez preferencji</div><div style="font-size:11px;color:var(--t2)">Dowolna wolna pracownik</div></div>
          ${DB.selEmp===null?'<div style="width:20px;height:20px;border-radius:50%;background:var(--rose);color:white;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700">✓</div>':''}
        </div>
        ${DB.employees.filter(e=>e.active).map(e=>`
        <div onclick="selectClientEmp(${e.id})" style="display:flex;align-items:center;gap:12px;padding:12px 14px;border:1.5px solid ${DB.selEmp===e.id?'var(--rose)':'var(--bd)'};border-radius:10px;cursor:pointer;background:${DB.selEmp===e.id?'var(--blush)':'var(--wh)'}">
          <div style="width:38px;height:38px;border-radius:50%;background:${e.color};color:white;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">${initials(e.name)}</div>
          <div style="flex:1"><div style="font-size:13px;font-weight:600;color:var(--t)">${e.name}</div><div style="font-size:11px;color:var(--t2)">${e.role==='owner'?'Właścicielka':'Pracownik'}</div></div>
          ${DB.selEmp===e.id?'<div style="width:20px;height:20px;border-radius:50%;background:var(--rose);color:white;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700">✓</div>':''}
        </div>`).join('')}
      </div>
      <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--t2);margin:20px 0 12px">Wybierz datę</div>
      <div class="date-strip">
        ${Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i+1);const ds=TermifyCore.dateKey(d);const days=['Nd','Pon','Wt','Sr','Czw','Pt','Sob'];return`<div class="date-pill ${DB.selDate===ds?'selected':''}" onclick="selectClientDate('${ds}')"><div class="dp-day">${days[d.getDay()]}</div><div class="dp-num">${d.getDate()}</div></div>`;}).join('')}
      </div>`:``}
      ${DB.selDate?`
      <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--t2);margin:20px 0 12px">Preferowana godzina</div>
      <div class="time-grid">
        ${TermifyCore.futureBookingTimes(DB.selDate, ['9:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00']).map(t=>{const taken=DB.appointments.some(a=>a.date===DB.selDate&&a.time===t)||DB.pending.some(a=>a.date===DB.selDate&&a.time===t);return`<div class="time-slot ${taken?'taken':DB.selTime===t?'selected':''}" onclick="${taken?"toast('Termin zajęty')":`selectClientTime('${t}')`}">${t}</div>`;}).join('')}
      </div>`:''}
      ${DB.selSvc&&DB.selDate&&DB.selTime?`
      <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--t2);margin:20px 0 12px">Podsumowanie</div>
      <div class="booking-summary" style="max-width:480px">
        <div class="bs-row"><span class="bs-label">Salon</span><span class="bs-value">${DB.activeSalon.name}</span></div>
        <div class="bs-row"><span class="bs-label">Usługa</span><span class="bs-value">${DB.selSvc.name}</span></div>
        <div class="bs-row"><span class="bs-label">Pracownik</span><span class="bs-value">${DB.selEmp?DB.employees.find(e=>e.id===DB.selEmp)?.name:'Dowolna'}</span></div>
        <div class="bs-row"><span class="bs-label">Data</span><span class="bs-value">${DB.selDate}</span></div>
        <div class="bs-row"><span class="bs-label">Godzina</span><span class="bs-value">${DB.selTime}</span></div>
        <div class="bs-row"><span class="bs-label">Cena</span><span class="bs-value">${DB.selSvc.price}</span></div>
      </div>
      <div class="sms-info" style="max-width:480px">📱 <strong>SMS bez aplikacji!</strong> Dostaniesz potwierdzenie i przypomnienie nawet bez apki.</div>
      <div class="field"><label for="booking-name">Imię i nazwisko</label><input id="booking-name" autocomplete="name" required></div>
      <div class="field"><label for="booking-phone">Telefon</label><input id="booking-phone" type="tel" autocomplete="tel" required></div>
      <button class="book-cta" style="max-width:480px" onclick="submitBookingRequest()">Wyślij prośbę o rezerwację</button>`:''}
    </div>`;
}

function renderClientVisitsLeft(el) {
  const myPending = DB.pending.filter(p=>p.name==='Klientka');
  const upcoming = DB.appointments.filter(a=>a.cid===2&&a.date>=today()).slice(0,3);
  el.innerHTML = `
    <div style="padding:14px">
      <div style="font-size:15px;font-weight:700;margin-bottom:12px">Moje wizyty</div>
      ${myPending.length?`<div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--t2);margin-bottom:8px">Oczekujące</div>${myPending.map(b=>`
        <div style="border:1px solid #FDE68A;border-radius:10px;padding:12px;margin-bottom:8px">
          <div style="font-size:13px;font-weight:700">${b.svc}</div>
          <div style="font-size:12px;color:var(--t2);margin-top:2px">${b.date} · ${b.time}</div>
          <span class="chip chip-yellow" style="margin-top:6px;display:inline-block">Oczekuje akceptacji</span>
        </div>`).join('')}`:''}
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--t2);margin:12px 0 8px">Nadchodzące</div>
      ${upcoming.map(a=>{const icons={'Manicure hybrydowy':'💅','Pedicure':'🦶','Przedluzanie rzes':'👁️','Stylizacja brwi':'✨'};return`
        <div style="border:1px solid var(--bd);border-radius:10px;padding:12px;margin-bottom:8px;display:flex;align-items:center;gap:10px">
          <span style="font-size:22px">${icons[a.svc]||'💅'}</span>
          <div><div style="font-size:13px;font-weight:700">${a.svc}</div><div style="font-size:12px;color:var(--t2);margin-top:1px">${a.date} · ${a.time}</div></div>
          <span class="chip chip-green" style="margin-left:auto">Potwierdzona</span>
        </div>`}).join('')||'<div style="color:var(--t2);font-size:13px">Brak nadchodzących</div>'}
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--t2);margin:12px 0 8px">Historia</div>
      ${[{s:'Manicure hybrydowy',d:'10 cze',i:'💅',rated:true},{s:'Pedicure',d:'28 maj',i:'🦶',rated:false}].map(b=>`
        <div style="border:1px solid var(--bd);border-radius:10px;padding:12px;margin-bottom:8px">
          <div style="display:flex;align-items:center;gap:10px">
            <span style="font-size:22px">${b.i}</span>
            <div style="flex:1"><div style="font-size:13px;font-weight:600">${b.s}</div><div style="font-size:12px;color:var(--t2)">${b.d} 2026</div></div>
            <span class="chip chip-gray">Zrealizowana</span>
          </div>
          ${b.rated
            ? '<div style="margin-top:8px;font-size:11px;color:var(--t2)">✅ Oceniono: ⭐⭐⭐⭐⭐</div>'
            : `<div style="margin-top:10px;border-top:1px solid var(--bd);padding-top:10px">
                <div style="font-size:11px;color:var(--t2);margin-bottom:6px">Oceń wizytę:</div>
                <div style="display:flex;gap:6px;align-items:center">
                  ${[1,2,3,4,5].map(n=>`<span onclick="rateVisit(this,${n})" style="font-size:22px;cursor:pointer;opacity:.4;transition:opacity .15s" onmouseover="this.style.opacity=1" onmouseout="this.style.opacity=.4">⭐</span>`).join('')}
                  <input id="rate-comment" placeholder="Dodaj komentarz..." style="flex:1;border:1px solid var(--bd);border-radius:8px;padding:6px 10px;font-size:12px;font-family:'Inter',sans-serif;color:var(--t);background:var(--sand);outline:none;margin-left:4px">
                  <button onclick="submitRating('${b.s}')" class="btn btn-primary btn-sm">Wyślij</button>
                </div>
              </div>`
          }
        </div>`).join('')}
    </div>`;
}

function renderClientProfileLeft(el) {
  el.innerHTML = `
    <div style="background:#1a1a1a;padding:20px 14px;display:flex;align-items:center;gap:12px">
      <div style="width:50px;height:50px;border-radius:50%;background:var(--grad);color:white;font-size:18px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">AK</div>
      <div><div style="font-size:16px;font-weight:700;color:#fff">Klientka</div><div style="font-size:12px;color:rgba(255,255,255,.55);margin-top:2px">klient@email.pl</div></div>
    </div>
    <div style="padding:14px">
      <div style="background:var(--wh);border:1px solid var(--bd);border-radius:12px;padding:14px;margin-bottom:12px">
        <div style="font-size:13px;font-weight:700;margin-bottom:4px">Program lojalnościowy</div>
        <div style="font-size:11px;color:var(--t2);margin-bottom:10px">5/10 wizyt — 5 do nagrody 20% zniżki</div>
        <div style="background:#F0F0F0;border-radius:20px;height:7px;overflow:hidden"><div style="background:var(--grad);height:100%;width:50%;border-radius:20px"></div></div>
      </div>
      <div class="cp-card">
        <div class="cp-row" onclick="toast('Edycja...')"><span class="cp-row-label">Dane osobowe</span><span class="cp-row-value">›</span></div>
        <div class="cp-row" onclick="toast('Zmiana hasła...')"><span class="cp-row-label">Zmień hasło</span><span class="cp-row-value">›</span></div>
        <div class="cp-row" onclick="toast('Ulubione...')"><span class="cp-row-label">Ulubione salony</span><span class="cp-row-value">›</span></div>
      </div>
      <div class="cp-card" style="margin-top:10px">
        <div style="padding:12px 14px;border-bottom:1px solid #F5F5F5"><div style="font-size:13px;font-weight:700">Powiadomienia SMS</div></div>
        <div class="toggle-row"><div><div class="toggle-label">Potwierdzenie rezerwacji</div></div><label class="toggle"><input type="checkbox" checked onchange="this.checked=!this.checked;toast('Ta opcja nie jest jeszcze dostępna.')"><div class="toggle-track"></div></label></div>
        <div class="toggle-row"><div><div class="toggle-label">Przypomnienie 24h przed</div></div><label class="toggle"><input type="checkbox" checked onchange="this.checked=!this.checked;toast('Ta opcja nie jest jeszcze dostępna.')"><div class="toggle-track"></div></label></div>
      </div>
    </div>`;
}

function rateVisit(el, stars) {
  el.parentElement.querySelectorAll('span').forEach((s,i) => {
    s.style.opacity = i < stars ? '1' : '0.4';
    s.dataset.selected = i < stars ? '1' : '0';
  });
  el.parentElement.dataset.stars = stars;
}

function submitRating(svc) {
  const starsEl = document.querySelector('[data-stars]');
  const stars = parseInt(starsEl?.dataset.stars || 5);
  const comment = document.getElementById('rate-comment')?.value || '';
  DB.ratings.unshift({ id: DB.nextId++, name: 'Klientka', stars, comment: comment || 'Świetna wizyta!', svc, date: today() });
  initOwnerDashboard();
  toast('Dziękujemy za ocenę! ⭐');
  setClientLeftTab('visits', null);
}

function renderClientHome(el) { renderClientSalonList(el); }

// ─── CZAT KLIENTKI ───
function renderClientChatLeft(el) {
  // Lista salonów z którymi klientka pisała
  const chats = Object.values(DB.chats).filter(c => c.msgs && c.msgs.length > 0);
  el.innerHTML = `
    <div style="padding:14px;border-bottom:1px solid var(--bd)">
      <div style="font-size:14px;font-weight:700;color:var(--t)">Wiadomości</div>
      <div style="font-size:12px;color:var(--t2);margin-top:2px">Czat z Twoimi salonami</div>
    </div>
    <div style="padding:8px">
      <div onclick="openClientChatRoom()"
           style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:10px;cursor:pointer;background:var(--blush)">
        <div style="width:44px;height:44px;border-radius:50%;background:var(--grad);color:white;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">SM</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:700;color:var(--t)">Salon</div>
          <div style="font-size:11px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Oczywiscie Kasiu! Mamy wolne...</div>
        </div>
        <div style="font-size:10px;color:var(--t3)">teraz</div>
      </div>
    </div>`;
}

function renderClientChatRight(el, salonId) {
  if (!el) return;
  // Pobierz wiadomosci z czatu klientki (id=2 to Klientka)
  const chat = DB.chats[2];
  const msgs = chat ? chat.msgs : [];

  el.innerHTML = `
    <div style="display:flex;flex-direction:column;height:100%">
      <div style="padding:14px 20px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:12px;flex-shrink:0">
        <div style="width:38px;height:38px;border-radius:50%;background:var(--grad);color:white;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center">SM</div>
        <div><div style="font-size:14px;font-weight:700">Salon</div><div style="font-size:11px;color:var(--gr)">● Online</div></div>
      </div>
      <div id="client-chat-msgs" style="flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:10px">
        ${msgs.map(m => `
          <div style="display:flex;justify-content:${m.d==='in'?'flex-start':'flex-end'}">
            <div style="max-width:70%;background:${m.d==='in'?'var(--sand)':'var(--rose)'};color:${m.d==='in'?'var(--t)':'white'};padding:10px 14px;border-radius:${m.d==='in'?'4px 14px 14px 14px':'14px 4px 14px 14px'};font-size:13px;line-height:1.4">
              ${m.t}
              <div style="font-size:10px;opacity:.6;margin-top:4px;text-align:right">${m.ts}</div>
            </div>
          </div>`).join('')}
      </div>
      <div style="padding:14px 20px;border-top:1px solid var(--bd);display:flex;gap:10px;flex-shrink:0">
        <input id="client-chat-input" type="text" placeholder="Napisz wiadomosc..." 
               style="flex:1;border:1.5px solid var(--bd);border-radius:22px;padding:10px 16px;font-size:13px;font-family:'Inter',sans-serif;color:var(--t);background:var(--sand);outline:none"
               onkeydown="if(event.key==='Enter')sendClientChatMsg()">
        <button onclick="sendClientChatMsg()" style="background:var(--grad);color:white;border:none;border-radius:50%;width:42px;height:42px;font-size:18px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0">➤</button>
      </div>
    </div>`;

  // Scroll na dół
  setTimeout(() => {
    const msgsEl = document.getElementById('client-chat-msgs');
    if (msgsEl) msgsEl.scrollTop = msgsEl.scrollHeight;
  }, 50);
}

async function sendClientChatMsg() {
  const inp = document.getElementById('client-chat-input');
  const text = inp?.value.trim();
  if (!text) return;

  // Dodaj wiadomosc klientki
  DB.chats[2].msgs.push({ d: 'in', t: text, ts: 'teraz' });
  DB.chats[2].unread = true;
  inp.value = '';
  openClientChatRoom();
  updateBadges();

  // Pokaz ze AI pisze
  const msgsEl = document.getElementById('client-chat-msgs');
  if (msgsEl) {
    const typing = document.createElement('div');
    typing.id = 'ai-typing';
    typing.style.cssText = 'display:flex;justify-content:flex-start;margin-bottom:4px';
    typing.innerHTML = '<div style="background:var(--sand);padding:10px 14px;border-radius:4px 14px 14px 14px;font-size:13px"><div class="ai-dots"><div class="ai-dot"></div><div class="ai-dot"></div><div class="ai-dot"></div></div></div>';
    msgsEl.appendChild(typing);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  // Przygotuj kontekst dla AI
  const today = TermifyCore.dateKey();
  const svcs = (SERVICES_BY_TYPE[DB.industry] || SERVICES_BY_TYPE.beauty).map(s => `${s.name} (${s.dur}, ${s.price})`).join(', ');

  // Znajdz wolne terminy (nastepne 7 dni)
  const freeSlots = [];
  const hours = ['9:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00'];
  for (let i = 1; i <= 7; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    const ds = TermifyCore.dateKey(d);
    const daySlots = hours.filter(h => !DB.appointments.some(a => a.date === ds && a.time === h) && !DB.pending.some(a => a.date === ds && a.time === h));
    if (daySlots.length > 0) freeSlots.push(`${ds}: ${daySlots.slice(0,3).join(', ')}`);
  }

  const systemPrompt = `Jestes asystentem AI salonu beauty salonu w aplikacji Termify. Pomagasz klientkom umawiac wizyty przez czat.

Dostepne uslugi: ${svcs}

Wolne terminy (najblizsze 7 dni):
${freeSlots.slice(0,4).join('\n')}

Zasady:
1. Odpowiadaj po polsku, krotko i przyjazne (max 3 zdania)
2. Gdy klientka chce wizyte - zaproponuj 2-3 konkretne terminy z listy wolnych
3. Gdy klientka wybierze termin - potwierdz i napisz dokladnie: "REZERWACJA: [usluga] | [data] | [godzina]" na koncu wiadomosci
4. Nie wymyslaj terminow - uzywaj tylko z listy wolnych
5. Bądź pomocny i profesjonalny`;

  try {
    const res = await TermifyCore.fetchWithTimeout('/ai.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 300,
        system: systemPrompt,
        messages: DB.chats[2].msgs.map(m => ({
          role: m.d === 'in' ? 'user' : 'assistant',
          content: m.t
        }))
      })
    });
    const data = await res.json();
    const reply = data.content?.[0]?.text || 'Dziekuje za wiadomosc! Jak moge pomoc?';

    // Usun typing indicator
    document.getElementById('ai-typing')?.remove();

    // Dodaj odpowiedz AI
    DB.chats[2].msgs.push({ d: 'out', t: reply, ts: 'teraz' });
    openClientChatRoom();

    // Sprawdz czy AI zaproponowalo rezerwacje
    if (reply.includes('REZERWACJA:')) {
      const match = reply.match(/REZERWACJA:\s*([^|]+)\|\s*([^|]+)\|\s*(.+)/);
      if (match) {
        const svc = match[1].trim();
        const date = match[2].trim();
        const time = match[3].trim().replace(/[^0-9:]/g, '');

        // Dodaj do pending automatycznie
        setTimeout(() => {
          DB.pending.push({
            id: DB.nextId++,
            cid: 2,
            name: 'Klientka',
            phone: '+48530356305',
            svc: svc,
            date: date,
            time: time,
            note: 'Rezerwacja przez AI czat',
            status: 'pending'
          });
          updateBadges();
          // Wyslij SMS potwierdzenie jesli Pro
          if (SALON_PLAN === 'pro') {
            sendSMS('+48530356305', `Czesc Ania! Twoja prosba o rezerwacje (${svc}, ${date} o ${time}) zostala wyslana do salonu. Poczekaj na potwierdzenie. - Termify`);
          }
          toast('Prosba o rezerwacje wyslana do salonu! ✅');
        }, 500);
      }
    }
  } catch(e) {
    document.getElementById('ai-typing')?.remove();
    DB.chats[2].msgs.push({ d: 'out', t: 'Przepraszam, mam chwilowy problem. Sprobuj ponownie za chwile.', ts: 'teraz' });
    openClientChatRoom();
  }

}
function setClientFilter(tag, el) {
  DB.activeFilter = tag;
  document.querySelectorAll('.filter-pill').forEach(p=>p.classList.remove('active'));
  if (el) el.classList.add('active');
  const filtered = tag==='Wszystkie'?SALONS:SALONS.filter(s=>s.tags.includes(tag));
  const listEl = document.getElementById('salon-list-items');
  if (listEl) listEl.innerHTML = renderSalonListItems(filtered);
}

function selectClientSvcByIndex(i) {
  const svcs = DB.services || [];
  selectClientSvc(svcs[i]);
}

function selectClientSvc(svc) {
  DB.selSvc = svc;
  DB.selEmp = null;
  DB.selDate = null;
  DB.selTime = null;
  renderClientBookRight(document.getElementById('client-right-content'));
}

function selectClientEmp(empId) {
  DB.selEmp = empId;
  DB.selDate = null;
  DB.selTime = null;
  renderClientBookRight(document.getElementById('client-right-content'));
}

function selectClientDate(date) {
  DB.selDate = date;
  DB.selTime = null;
  renderClientBookRight(document.getElementById('client-right-content'));
}

function selectMobileBookingTime(time) {
  const slot = DB.bookingSlots?.find(item => item.time === time && (!DB.selEmp || item.employee_id === DB.selEmp));
  if (DB.staffBooking && (!slot || new Date(slot.starts_at).getTime() <= Date.now())) {
    toast('Ten termin jest już niedostępny. Odświeżam godziny.');
    selectBookingDate(DB.selDate);
    return;
  }
  if (!DB.staffBooking && !TermifyCore.validateBooking(DB.selDate, time)) {
    DB.selTime = null;
    toast('Ta godzina już minęła. Wybierz późniejszy termin.');
    renderClientBooking();
    return;
  }
  DB.assignedEmployee = slot?.employee_id || null;
  DB.selectedSlot = slot || null;
  DB.selTime = time;
  renderClientBooking();
}

function selectClientTime(time) {
  if (!TermifyCore.validateBooking(DB.selDate, time)) {
    DB.selTime = null;
    toast('Ta godzina już minęła. Wybierz późniejszy termin.');
    renderClientBookRight(document.getElementById('client-right-content'));
    return;
  }
  DB.selTime = time;
  renderClientBookRight(document.getElementById('client-right-content'));
}

function toast(msg) {
  let el = document.getElementById('toast-el');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-el';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 6000);
}

// ─── SUPABASE ───
const SUPABASE_URL = window.TermifyConfig.supabaseURL;

// ─── JEZYKI ───
let LANG = 'pl';

const TRANSLATIONS = {
  pl: {
    appSub: 'Platforma rezerwacji dla salonów beauty',
    loginOwner: 'Właściciel salonu',
    loginClient: 'Klient',
    loginBtn: 'Zaloguj się',
    loginEmail: 'EMAIL',
    loginPass: 'HASŁO',
    noAccount: 'Nie masz konta?',
    registerSalon: 'Zarejestruj salon',
    remindPass: 'Przypomnij hasło',
    demoOwner: 'Demo\nWłaściciel',
    demoClient: 'Demo\nKlient',
    dashboard: 'Strona główna',
    pending: 'Rezerwacje',
    calendar: 'Kalendarz',
    messages: 'Wiadomości',
    employees: 'Pracownicy',
    clients: 'Klienci',
    loyalty: 'Lojalność',
    sms: 'SMS',
    revenue: 'Przychody',
    settings: 'Ustawienia',
    logout: 'Wyloguj',
    newVisit: '+ Nowa wizyta',
    newClient: 'Nowy klient',
    bookingMode: 'Tryb rezerwacji',
    searchSalons: 'Szukaj salonu...',
    myVisits: 'Moje wizyty',
    profile: 'Profil',
    chat: 'Wiadomości',
    discoverSalons: 'Odkryj salony',
    accept: 'Zaakceptuj rezerwację',
    reject: 'Odrzuć',
    save: 'Zapisz',
    cancel: 'Anuluj',
    book: 'Zarezerwuj',
    sendRequest: 'Wyślij prośbę o rezerwację',
    chooseSvc: 'Wybierz usługę',
    chooseEmp: 'Wybierz pracownika',
    chooseDate: 'Wybierz datę',
    chooseTime: 'Preferowana godzina',
    summary: 'Podsumowanie',
    noPreference: 'Bez preferencji',
    sendSmsBtn: 'Wyślij SMS',
    upgradeBtn: 'Ulepsz do Pro',
  },
  en: {
    appSub: 'Booking platform for beauty salons',
    loginOwner: 'Salon owner',
    loginClient: 'Client',
    loginBtn: 'Log in',
    loginEmail: 'EMAIL',
    loginPass: 'PASSWORD',
    noAccount: 'No account?',
    registerSalon: 'Register salon',
    remindPass: 'Forgot password',
    demoOwner: 'Demo\nOwner',
    demoClient: 'Demo\nClient',
    dashboard: 'Dashboard',
    pending: 'Bookings',
    calendar: 'Calendar',
    messages: 'Messages',
    employees: 'Staff',
    clients: 'Clients',
    loyalty: 'Loyalty',
    sms: 'SMS',
    revenue: 'Revenue',
    settings: 'Settings',
    logout: 'Log out',
    newVisit: '+ New visit',
    newClient: 'New client',
    bookingMode: 'Booking mode',
    searchSalons: 'Search salon...',
    myVisits: 'My visits',
    profile: 'Profile',
    chat: 'Messages',
    discoverSalons: 'Discover salons',
    accept: 'Accept booking',
    reject: 'Reject',
    save: 'Save',
    cancel: 'Cancel',
    book: 'Book',
    sendRequest: 'Send booking request',
    chooseSvc: 'Choose service',
    chooseEmp: 'Choose staff member',
    chooseDate: 'Choose date',
    chooseTime: 'Available times',
    summary: 'Summary',
    noPreference: 'No preference',
    sendSmsBtn: 'Send SMS',
    upgradeBtn: 'Upgrade to Pro',
  },
  de: {
    appSub: 'Buchungsplattform für Beauty-Salons',
    loginOwner: 'Saloninhaber',
    loginClient: 'Kunde',
    loginBtn: 'Anmelden',
    loginEmail: 'E-MAIL',
    loginPass: 'PASSWORT',
    noAccount: 'Kein Konto?',
    registerSalon: 'Salon registrieren',
    remindPass: 'Passwort vergessen',
    demoOwner: 'Demo\nInhaber',
    demoClient: 'Demo\nKunde',
    dashboard: 'Übersicht',
    pending: 'Buchungen',
    calendar: 'Kalender',
    messages: 'Nachrichten',
    employees: 'Mitarbeiter',
    clients: 'Kunden',
    loyalty: 'Treue',
    sms: 'SMS',
    revenue: 'Umsatz',
    settings: 'Einstellungen',
    logout: 'Abmelden',
    newVisit: '+ Neuer Termin',
    newClient: 'Neuer Kunde',
    bookingMode: 'Buchungsmodus',
    searchSalons: 'Salon suchen...',
    myVisits: 'Meine Termine',
    profile: 'Profil',
    chat: 'Nachrichten',
    discoverSalons: 'Salons entdecken',
    accept: 'Buchung annehmen',
    reject: 'Ablehnen',
    save: 'Speichern',
    cancel: 'Abbrechen',
    book: 'Buchen',
    sendRequest: 'Buchungsanfrage senden',
    chooseSvc: 'Service wählen',
    chooseEmp: 'Mitarbeiter wählen',
    chooseDate: 'Datum wählen',
    chooseTime: 'Verfügbare Zeiten',
    summary: 'Zusammenfassung',
    noPreference: 'Keine Präferenz',
    sendSmsBtn: 'SMS senden',
    upgradeBtn: 'Auf Pro upgraden',
  },
  uk: {
    appSub: 'Платформа бронювання для салонів краси',
    loginOwner: 'Власник салону',
    loginClient: 'Клієнт',
    loginBtn: 'Увійти',
    loginEmail: 'ЕЛЕКТРОННА ПОШТА',
    loginPass: 'ПАРОЛЬ',
    noAccount: 'Немає акаунту?',
    registerSalon: 'Зареєструвати салон',
    remindPass: 'Забули пароль',
    demoOwner: 'Демо\nВласник',
    demoClient: 'Демо\nКлієнт',
    dashboard: 'Головна',
    pending: 'Бронювання',
    calendar: 'Календар',
    messages: 'Повідомлення',
    employees: 'Співробітники',
    clients: 'Клієнти',
    loyalty: 'Лояльність',
    sms: 'SMS',
    revenue: 'Дохід',
    settings: 'Налаштування',
    logout: 'Вийти',
    newVisit: '+ Новий запис',
    newClient: 'Новий клієнт',
    bookingMode: 'Режим бронювання',
    searchSalons: 'Пошук салону...',
    myVisits: 'Мої візити',
    profile: 'Профіль',
    chat: 'Повідомлення',
    discoverSalons: 'Знайти салони',
    accept: 'Підтвердити',
    reject: 'Відхилити',
    save: 'Зберегти',
    cancel: 'Скасувати',
    book: 'Забронювати',
    sendRequest: 'Надіслати запит',
    chooseSvc: 'Оберіть послугу',
    chooseEmp: 'Оберіть майстра',
    chooseDate: 'Оберіть дату',
    chooseTime: 'Доступний час',
    summary: 'Підсумок',
    noPreference: 'Без уподобань',
    sendSmsBtn: 'Надіслати SMS',
    upgradeBtn: 'Перейти на Pro',
  },
  cs: {
    appSub: 'Rezervační platforma pro krásy salony',
    loginOwner: 'Majitel salonu',
    loginClient: 'Klient',
    loginBtn: 'Přihlásit se',
    loginEmail: 'E-MAIL',
    loginPass: 'HESLO',
    noAccount: 'Nemáte účet?',
    registerSalon: 'Registrovat salon',
    remindPass: 'Zapomenuté heslo',
    demoOwner: 'Demo\nMajitel',
    demoClient: 'Demo\nKlient',
    dashboard: 'Přehled',
    pending: 'Rezervace',
    calendar: 'Kalendář',
    messages: 'Zprávy',
    employees: 'Zaměstnanci',
    clients: 'Klienti',
    loyalty: 'Věrnost',
    sms: 'SMS',
    revenue: 'Příjmy',
    settings: 'Nastavení',
    logout: 'Odhlásit',
    newVisit: '+ Nová návštěva',
    newClient: 'Nový klient',
    bookingMode: 'Režim rezervace',
    searchSalons: 'Hledat salon...',
    myVisits: 'Moje návštěvy',
    profile: 'Profil',
    chat: 'Zprávy',
    discoverSalons: 'Objevit salony',
    accept: 'Přijmout rezervaci',
    reject: 'Odmítnout',
    save: 'Uložit',
    cancel: 'Zrušit',
    book: 'Rezervovat',
    sendRequest: 'Odeslat žádost',
    chooseSvc: 'Vyberte službu',
    chooseEmp: 'Vyberte zaměstnance',
    chooseDate: 'Vyberte datum',
    chooseTime: 'Dostupné časy',
    summary: 'Shrnutí',
    noPreference: 'Bez preference',
    sendSmsBtn: 'Odeslat SMS',
    upgradeBtn: 'Upgradovat na Pro',
  }
};

function t(key) {
  return TRANSLATIONS[LANG]?.[key] || TRANSLATIONS.pl[key] || key;
}

function setLang(lang) {
  LANG = lang;
  document.documentElement.lang = lang;

  // Aktualizuj wszystkie przyciski jezykowe
  document.querySelectorAll('.lang-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.lang === lang);
  });

  // Aktualizuj elementy z data-t
  document.querySelectorAll('[data-t]').forEach(el => {
    const key = el.dataset.t;
    if (el.tagName === 'INPUT' && el.placeholder !== undefined) {
      el.placeholder = t(key);
    } else {
      el.textContent = t(key);
    }
  });

  // Aktualizuj nawigacje sidebar
  const navMap = {
    'dashboard': 'dashboard', 'pending': 'pending', 'calendar': 'calendar',
    'chat': 'messages', 'employees': 'employees', 'clients': 'clients',
    'loyalty': 'loyalty', 'sms': 'sms', 'revenue': 'revenue', 'settings': 'settings'
  };
  document.querySelectorAll('.nav-item[data-panel]').forEach(el => {
    const panel = el.dataset.panel;
    const key = navMap[panel];
    if (key) {
      const icon = el.querySelector('.nav-icon');
      const iconHtml = icon ? icon.outerHTML : '';
      el.innerHTML = iconHtml + t(key);
    }
  });

  // Aktualizuj topbar przyciski
  const newVisitBtn = document.querySelector('[onclick="openModal(\'modal-appt\')"]');
  if (newVisitBtn) newVisitBtn.textContent = t('newVisit');
  const newClientBtn = document.querySelector('[onclick="openModal(\'modal-client\')"]');
  if (newClientBtn) newClientBtn.textContent = t('newClient');

  // Aktualizuj login jezeli widoczny
  const loginTab0 = document.querySelector('.login-tab:first-child');
  const loginTab1 = document.querySelector('.login-tab:last-child');
  if (loginTab0) loginTab0.textContent = t('loginOwner');
  if (loginTab1) loginTab1.textContent = t('loginClient');
  updateLoginPresentation();
  const loginBtn = document.querySelector('.btn-full[onclick="doLogin()"]');
  if (loginBtn) loginBtn.textContent = t('loginBtn');

  // Aktualizuj panel klientki
  const clientTabs = document.querySelectorAll('.client-left-tab');
  const clientTabKeys = ['discoverSalons', 'myVisits', 'chat', 'profile'];
  const clientTabIcons = ['🔍', '📅', '💬', '👤'];
  clientTabs.forEach((tab, i) => {
    if (clientTabKeys[i]) {
      tab.innerHTML = `<span style="font-size:17px">${clientTabIcons[i]}</span> ${t(clientTabKeys[i])}`;
    }
  });

  // Aktualizuj aktywny panel jesli jest otwarty
  const activePanel = document.querySelector('.panel.active');
  if (activePanel) {
    const panelId = activePanel.id?.replace('panel-', '');
    if (panelId === 'clients') renderClients('');
    if (panelId === 'employees') renderEmployees();
    if (panelId === 'sms') renderSMS();
    if (panelId === 'pending') renderPending();
  }

  // Aktualizuj wyloguj
  document.querySelectorAll('[onclick="doLogout()"] .nav-item, [onclick="doLogout()"]').forEach(el => {
    if (el.querySelector) {
      const span = el.querySelector('span:not(.nav-icon)');
    }
  });
}

function applyTranslations() {
  setLang(LANG);
}

// Follow device preferences; an old manual selection must not override iOS.
function resolveSystemLanguage(languages) {
  for (const language of languages || []) {
    const code = String(language).toLowerCase().split(/[-_]/)[0];
    if (Object.prototype.hasOwnProperty.call(TRANSLATIONS, code)) return code;
  }
  return 'en';
}

(function loadLang() {
  LANG = resolveSystemLanguage(window.termifyPreferredLanguages || navigator.languages || [navigator.language]);
})();
window.addEventListener('languagechange', () => {
  setLang(resolveSystemLanguage(navigator.languages || [navigator.language]));
});

// ─── SMSAPI ───
const SALON_PLAN = 'pro'; // Jeden plan — wszystkie funkcje dostępne

// Zapisz wyslany SMS do historii (sms_log). Nie blokuje wysylki gdy sie nie uda.
async function logSMS(phone, message, kind) {
  if (!DB.salon_id) return;
  try {
    const cli = (DB.clients || []).find(c => (c.phone || '').replace(/\D/g,'').endsWith((phone||'').replace(/\D/g,'').slice(-9)));
    await sb.post('sms_log', {
      salon_id: DB.salon_id,
      client_name: cli?.name || null,
      phone: phone,
      message: message,
      kind: kind || 'manual',
      status: 'sent'
    });
  } catch(e) { console.warn('logSMS', e.message); }
}

async function sendSMS(phone, message, force = false) {
  try {
    // Normalizuj numer
    let to = phone.replace(/[\s\-\(\)]/g, '').replace(/^\+/, '');
    if (to.startsWith('48')) {
      // ok
    } else if (to.startsWith('0')) {
      to = '48' + to.slice(1);
    } else if (to.length === 9) {
      to = '48' + to;
    }
    console.log('Wysylam SMS na:', to, '| Tresc:', message);
    const res = await TermifyCore.fetchWithTimeout('/sms.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ to, message, from: '' })
    });
    const data = await res.text();
    console.log('SMS response:', data);
    const ok = data.includes('"list"') || data.includes('count') || !data.includes('error');
    if (ok) { await logSMS(phone, message, force ? 'manual' : 'manual'); }
    return ok;
  } catch(e) {
    console.error('SMS error:', e);
    return false;
  }
}

// Wyslij SMS potwierdzajacy akceptacje rezerwacji
async function sendConfirmationSMS(clientName, clientPhone, svc, date, time) {
  const firstName = clientName.split(' ')[0];
  const msg = `Czesc ${firstName}! Twoja rezerwacja zostala potwierdzona: ${svc}, ${date} o ${time}. Do zobaczenia! - Termify`;
  return await sendSMS(clientPhone, msg);
}

// Wyslij SMS przypomnienie 24h przed wizyta
async function sendReminderSMS(clientName, clientPhone, svc, date, time) {
  const firstName = clientName.split(' ')[0];
  const msg = `Czesc ${firstName}! Przypomnienie: jutro o ${time} masz wizyte (${svc}). Do zobaczenia! - Termify`;
  return await sendSMS(clientPhone, msg);
}
const SUPABASE_ANON = window.TermifyConfig.supabaseAnonKey;

const sb = {
  h: { 'apikey': SUPABASE_ANON, 'Authorization': 'Bearer ' + SUPABASE_ANON, 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
  // Wspolna obsluga: gdy baza odrzuci zapytanie, RZUCAMY wyjatek z prawdziwym
  // komunikatem (RLS, zla kolumna itp.) zamiast go po cichu ukrywac.
  async _req(method, t, { params='', body=null } = {}) {
    const url = `${SUPABASE_URL}/rest/v1/${t}${params ? '?' + params : ''}`;
    const epoch = sessionEpoch;
    const opt = { method, headers: { ...this.h } };
    if (body !== null) opt.body = JSON.stringify(body);
    let r = await TermifyCore.fetchWithTimeout(url, opt);
    if (r.status === 401 && localStorage.getItem('termify_refresh_token')) {
      await refreshSession();
      opt.headers.Authorization = this.h.Authorization;
      r = await TermifyCore.fetchWithTimeout(url, opt);
    }
    if (epoch !== sessionEpoch) throw new Error('Sesja została zmieniona.');
    if (!r.ok) {
      let msg = `HTTP ${r.status}`;
      try { const e = await r.json(); msg = e.message || e.hint || JSON.stringify(e); } catch(_) {}
      throw new Error(msg);
    }
    if (r.status === 204) return null;
    const txt = await r.text();
    return txt ? JSON.parse(txt) : null;
  },
  async get(t, p='') { return (await this._req('GET', t, { params: p })) || []; },
  async post(t, d)     { const rows = await this._req('POST', t, { body: d }); return Array.isArray(rows) ? rows[0] : rows; },
  async patch(t, id, d){ return await this._req('PATCH', t, { params: `id=eq.${id}`, body: d }); },
  async del(t, p)      { return await this._req('DELETE', t, { params: p }); }
};

// ─── INIT ───
(function init() {
  const now = new Date();
  setLang(LANG);
  const days = ['Niedziela','Poniedzialek','Wtorek','Sroda','Czwartek','Piatek','Sobota'];
  const months = ['stycznia','lutego','marca','kwietnia','maja','czerwca','lipca','sierpnia','wrzesnia','pazdziernika','listopada','grudnia'];
  const dateStr = `${days[now.getDay()]}, ${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
  const subEl = document.getElementById('owner-page-sub');
  if (subEl) subEl.textContent = dateStr;

  // Przywróć zapisany motyw
  const savedTheme = localStorage.getItem('rezivo_theme');
  if (savedTheme && savedTheme !== 'light') {
    setTheme(savedTheme, null);
    // Zaznacz właściwy przycisk motywu
    const themeBtn = document.querySelector(`.theme-option.tp-${savedTheme === 'dark' ? 'dark' : 'purple'}`);
    if (themeBtn) themeBtn.classList.add('selected');
    const lightBtn = document.querySelector('.theme-option.tp-light');
    if (lightBtn) lightBtn.classList.remove('selected');
  }
})();


/* Session lifecycle and shared action handling. */
let sessionEpoch = 0;
let refreshPromise = null;
const initialDatabaseState = JSON.stringify(DB);

function saveSession(data, role) {
  currentUser = data.user;
  sb.h.Authorization = 'Bearer ' + data.access_token;
  localStorage.setItem('termify_token', data.access_token);
  localStorage.setItem('termify_user', JSON.stringify(data.user));
  localStorage.setItem('termify_role', role);
  if (data.refresh_token) localStorage.setItem('termify_refresh_token', data.refresh_token);
}

function clearSession() {
  sessionEpoch += 1;
  currentUser = null;
  currentSalon = null;
  sb.h.Authorization = 'Bearer ' + SUPABASE_ANON;
  for (const key of ['termify_token', 'termify_refresh_token', 'termify_user', 'termify_role',
    'termify_name', 'termify_phone', 'termify_profile', 'salon_smsapi_token', 'ob_salon']) {
    localStorage.removeItem(key);
  }
  clearInterval(window._chatBadgeTimer);
  window._chatBadgeTimer = null;
  for (const key of Object.keys(DB)) delete DB[key];
  Object.assign(DB, JSON.parse(initialDatabaseState));
  window.REAL_SALONS = [];
  document.querySelectorAll('input, textarea').forEach(field => {
    if (field.type !== 'checkbox' && field.type !== 'radio') field.value = '';
  });
  document.querySelectorAll('.modal-bg.open').forEach(modal => modal.classList.remove('open'));
  closeSimpleModal();
}

async function refreshSession() {
  if (refreshPromise) return refreshPromise;
  const epoch = sessionEpoch;
  refreshPromise = (async () => {
    const token = localStorage.getItem('termify_refresh_token');
    if (!token) throw new Error('Zaloguj się ponownie.');
    const response = await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: token })
    });
    const data = await response.json();
    if (epoch !== sessionEpoch) throw new Error('Sesja została zmieniona.');
    if (!response.ok || !data.access_token || !data.user) {
      if (response.status === 400 || response.status === 401) {
        clearSession();
        showScreen('s-login');
      }
      throw new Error('Nie udało się odnowić sesji. Zaloguj się ponownie.');
    }
    saveSession(data, localStorage.getItem('termify_role') || 'client');
  })();
  try { return await refreshPromise; }
  finally { refreshPromise = null; }
}

async function requestPasswordReset() {
  const field = document.getElementById('login-email');
  if (!field.value.trim() || !field.checkValidity()) throw new Error('Wpisz poprawny email w polu logowania.');
  const response = await TermifyCore.fetchWithTimeout(SUPABASE_URL + '/auth/v1/recover', {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: field.value.trim() })
  });
  if (!response.ok) throw new Error('Nie udało się wysłać wiadomości. Spróbuj ponownie później.');
  toast('Jeśli konto istnieje, otrzymasz wiadomość z instrukcjami zmiany hasła.');
}

function protectAction(name) {
  const action = window[name];
  window[name] = (...args) => TermifyCore.singleFlight(name, async () => {
    const buttons = Array.from(document.querySelectorAll('button[onclick]'))
      .filter(button => button.getAttribute('onclick').includes(name + '('));
    const states = buttons.map(button => ({ button, disabled: button.disabled, text: button.textContent }));
    buttons.forEach(button => { button.disabled = true; button.setAttribute('aria-busy', 'true'); });
    try { return await action(...args); }
    catch (error) { toast(error.message || 'Nie udało się wykonać operacji. Spróbuj ponownie.'); }
    finally {
      states.forEach(({ button, disabled, text }) => {
        if (['doRegister', 'doRegisterClient'].includes(name)) button.textContent = text;
        button.disabled = disabled;
        button.removeAttribute('aria-busy');
      });
    }
  });
}

function improveControls(root) {
  if (!(root instanceof Element) && root !== document) return;
  const elements = root === document ? [] : [root];
  elements.push(...root.querySelectorAll('input, textarea, select, div[onclick], a[onclick], button'));
  for (const element of elements) {
    if (element.matches('input,textarea,select')) {
      const label = element.closest('.field')?.querySelector('label');
      if (label && element.id) label.htmlFor = element.id;
      if (!label && element.placeholder && !element.hasAttribute('aria-label')) {
        element.setAttribute('aria-label', element.placeholder);
      }
      if (element.type === 'email') { element.autocapitalize = 'none'; element.spellcheck = false; }
    }
    if (element.matches('div[onclick],a[onclick]:not([href])') && !element.querySelector('button,input,select,textarea')) {
      element.setAttribute('role', 'button');
      element.tabIndex = 0;
    }
    if (element.matches('button') && ['←','‹','›','×','➤'].includes(element.textContent.trim())) {
      const labels = { '←': 'Wstecz', '‹': 'Poprzedni', '›': 'Następny', '×': 'Zamknij', '➤': 'Wyślij wiadomość' };
      element.setAttribute('aria-label', labels[element.textContent.trim()]);
    }
  }
}

for (const name of ['doLogin', 'doLogout', 'doRegister', 'doRegisterClient', 'requestPasswordReset',
  'saveAppointment', 'saveClient', 'saveEditClient', 'submitBookingRequest', 'sendChatMessage',
  'saveEmployeeServices', 'sendClientMsg', 'sendClientChatMsg', 'saveEmployee', 'handlePending', 'openClientSalon', 'openSalonDetail', 'saveSalonSettings', 'saveWorkingHours', 'toggleEmployee']) protectAction(name);

window.addEventListener('unhandledrejection', event => {
  event.preventDefault();
  toast(event.reason?.message || 'Nie udało się wczytać danych. Spróbuj ponownie.');
});
window.addEventListener('offline', () => toast('Brak internetu. Dane wymagają połączenia z serwerem.'));
document.addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[role="button"]')) {
    event.preventDefault();
    event.target.click();
  }
  if (event.key === 'Enter' && event.target.id === 'login-pass') doLogin();
});
improveControls(document);
new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(improveControls)))
  .observe(document.body, { childList: true, subtree: true });
restoreSession();

function contactSalon() {
  const phone = String(DB.activeSalon?.phone || '').trim();
  if (!phone) { toast('Salon nie udostępnił numeru telefonu.'); return; }
  try { window.location.href = 'tel:' + TermifyCore.normalizePhone(phone); }
  catch (error) { toast(error.message); }
}
function openSalonMap() {
  const salon = DB.activeSalon;
  const address = String(salon?.addr || '').trim();
  if (!address || address === 'Polska') { toast('Salon nie udostępnił adresu.'); return; }
  window.location.href = 'https://maps.apple.com/?q=' + encodeURIComponent(address);
}

function populateSalonSettings() {
  const fields = { 'set-salon-name': 'name', 'set-salon-addr': 'address',
    'set-salon-phone': 'phone', 'set-salon-email': 'email', 'set-salon-description': 'description' };
  for (const [id, key] of Object.entries(fields)) {
    const input = document.getElementById(id);
    if (input) input.value = currentSalon?.[key] || '';
  }
  document.querySelectorAll('[data-working-day]').forEach(row => {
    const hours = DB.hours?.[row.dataset.workingDay];
    const checkbox = row.querySelector('input[type=checkbox]');
    const times = row.querySelectorAll('input[type=time]');
    checkbox.checked = hours?.open === true;
    times[0].value = hours?.from?.slice(0, 5) || '09:00';
    times[1].value = hours?.to?.slice(0, 5) || '17:00';
    times.forEach(input => { input.disabled = !checkbox.checked; });
  });
}
async function saveSalonSettings() {
  if (!DB.salon_id) throw new Error('Najpierw skonfiguruj salon.');
  const name = document.getElementById('set-salon-name').value.trim();
  if (!name) throw new Error('Podaj nazwę salonu.');
  const email = document.getElementById('set-salon-email');
  if (email.value && !email.checkValidity()) throw new Error('Podaj poprawny email salonu.');
  const phone = document.getElementById('set-salon-phone').value.trim();
  const values = {
    name, address: document.getElementById('set-salon-addr').value.trim(),
    phone: phone ? TermifyCore.normalizePhone(phone) : null,
    email: email.value.trim(),
    description: document.getElementById('set-salon-description').value.trim()
  };
  await sb.patch('salons', DB.salon_id, values);
  Object.assign(currentSalon, values);
  const title = document.getElementById('sidebar-salon-name');
  if (title) title.textContent = name;
  toast('Dane salonu zapisane.');
}
async function saveWorkingHours() {
  if (!DB.salon_id) throw new Error('Najpierw skonfiguruj salon.');
  const rows = Array.from(document.querySelectorAll('[data-working-day]')).map(row => {
    const times = row.querySelectorAll('input[type=time]');
    return { salon_id: DB.salon_id, day: row.dataset.workingDay,
      is_open: row.querySelector('input[type=checkbox]').checked,
      time_from: times[0].value || '09:00', time_to: times[1].value || '17:00' };
  });
  if (rows.some(row => row.is_open && row.time_from >= row.time_to)) {
    throw new Error('Godzina zamknięcia musi być późniejsza niż otwarcia.');
  }
  const existing = await sb.get('working_hours', 'salon_id=eq.' + encodeURIComponent(DB.salon_id));
  for (const row of rows) {
    const saved = existing.find(item => item.day === row.day);
    if (saved) await sb.patch('working_hours', saved.id, row);
    else await sb.post('working_hours', row);
    DB.hours = DB.hours || {};
    DB.hours[row.day] = { open: row.is_open, from: row.time_from, to: row.time_to };
  }
  toast('Godziny pracy zapisane.');
}

function modernIcon(name) {
  const paths = {
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
    sparkle: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
    calendar: '<rect x="4" y="5" width="16" height="16" rx="4"/><path d="M8 3v4m8-4v4M4 11h16m-11 5 2 2 4-4"/>'
  };
  return '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.sparkle) + '</svg>';
}

function selectDiscoveryCategory(button) {
  DB.discoveryCategory = button.dataset.category;
  document.querySelectorAll('.category-chip').forEach(chip => {
    chip.classList.toggle('selected', chip === button);
    chip.setAttribute('aria-pressed', String(chip === button));
  });
  renderClientSalonsGrid(document.getElementById('discovery-search')?.value || '');
}
