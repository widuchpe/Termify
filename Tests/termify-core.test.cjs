const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../Termify/termify-core.js');
const app = fs.readFileSync(require.resolve('../Termify/termify-app.js'), 'utf8');

test('today only shows future slots, including the exact minute boundary', () => {
    const hours = ['9:00', '12:00', '13:00', '17:00'];
    assert.deepEqual(core.futureBookingTimes('2026-12-08', hours, new Date(2026, 11, 8, 12, 0, 0)), ['13:00', '17:00']);
    assert.deepEqual(core.futureBookingTimes('2026-12-08', hours, new Date(2026, 11, 8, 11, 59, 59)), ['12:00', '13:00', '17:00']);
    assert.deepEqual(core.futureBookingTimes('2026-12-08', hours, new Date(2026, 11, 8, 17, 0)), []);
    assert.deepEqual(core.futureBookingTimes('2026-12-09', hours, new Date(2026, 11, 8, 17, 0)), hours);
    assert.deepEqual(core.futureBookingTimes('2026-12-08', hours, new Date(2026, 11, 9, 0, 0)), []);
});

test('a stale time button refreshes the list without selecting the expired slot', () => {
    let refreshed = 0;
    const context = { DB: { selDate: '2026-12-08', selTime: null }, TermifyCore: { validateBooking: () => false },
        toast() {}, renderClientBooking: () => refreshed++ };
    vm.createContext(context);
    const start = app.indexOf('function selectMobileBookingTime(');
    vm.runInContext(app.slice(start, app.indexOf('\n}', start) + 2), context);
    context.selectMobileBookingTime('12:00');
    assert.equal(context.DB.selTime, null);
    assert.equal(refreshed, 1);
});

test('booking back moves from summary through time and date to salon service list', async () => {
    const service = { name: 'Manicure' };
    const database = { activeSalon: { id: 100 }, selSvc: service, selDate: '2027-01-03', selTime: '12:00', selEmp: 'staff', bookWeekOffset: 2 };
    const content = { scrollTop: 500, scrollIntoView() {} };
    let salonRendered = false;
    let renders = 0;
    let openedSalon;
    const context = { DB: database, document: { getElementById: id => id === 'client-svcs-list' && !salonRendered ? null : content },
        renderClientBooking: () => renders++, openClientSalon: id => { openedSalon = id; salonRendered = true; } };
    vm.createContext(context);
    vm.runInContext(getFunction('showSalonServiceSelection'), context);
    const start = app.indexOf('function goBackClientBooking()');
    vm.runInContext(app.slice(start, app.indexOf('\n}', start) + 2), context);
    await context.goBackClientBooking();
    assert.equal(database.selTime, null);
    assert.equal(database.selDate, '2027-01-03');
    await context.goBackClientBooking();
    assert.equal(database.selDate, null);
    assert.equal(database.selSvc, service);
    await context.goBackClientBooking();
    assert.equal(database.selSvc, null);
    assert.equal(database.selEmp, null);
    assert.equal(database.bookWeekOffset, 0);
    assert.equal(content.scrollTop, 0);
    await context.goBackClientBooking();
    assert.equal(openedSalon, 100);
    assert.equal(renders, 2);
    assert.match(app, /onclick="goBackClientBooking\(\)"/);
});

function salonActionContext(salon) {
    const messages = [];
    const context = { DB: { activeSalon: salon }, TermifyCore: core,
        window: { location: { href: '' } }, toast: message => messages.push(message) };
    vm.createContext(context);
    for (const name of ['contactSalon', 'openSalonMap']) {
        const start = app.indexOf('function ' + name + '(');
        vm.runInContext(app.slice(start, app.indexOf('\n}', start) + 2), context);
    }
    return { context, messages };
}

function bookingContext(overrides = {}) {
    const context = { DB: { staffBooking: true, bookingStaff: [{ id: 'a', name: 'Anna' }, { id: 'b', name: 'Basia' }],
        selSvc: { id: 'svc' }, activeSalon: { id: 'salon' }, selDate: '2099-01-02', selEmp: null },
        TermifyCore: core, activeClientTab: 'discover', renderClientBooking() {}, toast() {},
        ...overrides };
    vm.createContext(context);
    for (const name of ['selectBookingEmployee', 'bookingEmployeeName', 'selectMobileBookingTime', 'goBackClientBooking']) {
        const start = app.indexOf('function ' + name + '(');
        vm.runInContext(app.slice(start, app.indexOf('\n}', start) + 2), context);
    }
    vm.runInContext(getFunction('selectBookingDate'), context);
    return context;
}

test('any employee chooses the actual available specialist and changing employee clears time', () => {
    const ctx = bookingContext();
    ctx.DB.bookingSlots = [{ time: '10:00', employee_id: 'b', starts_at: '2099-01-02T09:00:00Z' }];
    ctx.selectMobileBookingTime('10:00');
    assert.equal(ctx.DB.assignedEmployee, 'b');
    assert.equal(ctx.bookingEmployeeName(), 'Basia');
    ctx.selectBookingEmployee('a');
    assert.equal(ctx.DB.selTime, null);
    assert.equal(ctx.DB.selDate, null);
    assert.equal(ctx.DB.assignedEmployee, null);
    assert.equal(ctx.DB.selEmp, 'a');
    assert.equal(ctx.DB.staffChosen, true);
});

test('specific employee never selects another employee slot', () => {
    const ctx = bookingContext();
    let refreshed = false;
    ctx.selectBookingDate = () => { refreshed = true; };
    ctx.DB.selEmp = 'a';
    ctx.DB.bookingSlots = [{ time: '10:00', employee_id: 'b', starts_at: '2099-01-02T09:00:00Z' }];
    ctx.selectMobileBookingTime('10:00');
    assert.equal(ctx.DB.selTime, undefined);
    assert.equal(refreshed, true);
});

test('availability ignores an old response after selecting a different date', async () => {
    const waiting = [];
    const ctx = bookingContext({ sb: { _req: (method, path, body) => new Promise(resolve => waiting.push({ resolve, body })) } });
    const first = ctx.selectBookingDate('2099-01-02');
    const second = ctx.selectBookingDate('2099-01-03');
    waiting[1].resolve([{ time: '11:00', employee_id: 'a' }]);
    await second;
    waiting[0].resolve([{ time: '09:00', employee_id: 'b' }]);
    await first;
    assert.equal(ctx.DB.selDate, '2099-01-03');
    assert.equal(ctx.DB.bookingSlots[0].time, '11:00');
    assert.equal(ctx.DB.slotsLoading, false);
});

test('availability errors show no fabricated slots and can be retried', async () => {
    const ctx = bookingContext({ sb: { _req: async () => { throw Error('offline'); } } });
    await ctx.selectBookingDate('2099-01-02');
    assert.equal(ctx.DB.bookingSlots.length, 0);
    assert.ok(ctx.DB.slotsError);
    ctx.sb._req = async () => [{ time: '12:00', employee_id: 'a' }];
    await ctx.selectBookingDate('2099-01-02');
    assert.equal(ctx.DB.slotsError, '');
    assert.equal(ctx.DB.bookingSlots.length, 1);
});

test('back from day returns to employee selection before the salon service list', () => {
    const ctx = bookingContext({ document: { getElementById: () => ({ scrollTop: 1 }) } });
    ctx.DB.staffChosen = true;
    ctx.DB.selDate = null;
    ctx.DB.selEmp = 'a';
    ctx.goBackClientBooking();
    assert.equal(ctx.DB.staffChosen, false);
    assert.equal(ctx.DB.selEmp, null);
    assert.equal(ctx.DB.selSvc.id, 'svc');
});

test('staff booking writes concrete employee via RPC and only then navigates to visits', async () => {
    const calls = [];
    const ctx = bookingContext({
        document: { getElementById: id => ({ value: id === 'booking-name' ? 'Anna' : '600123456' }) },
        TermifyCore: { ...core, fetchWithTimeout: async () => ({ ok: true, json: async () => ({ status: 'trusted', require_deposit: false }) }) },
        sb: { _req: async (method, path, options) => { calls.push({ path, ...options }); return { id: 'saved' }; } },
        clientTab: tab => calls.push(tab)
    });
    ctx.DB.selTime = '10:00';
    ctx.DB.pending = [];
    ctx.DB.assignedEmployee = 'b';
    ctx.DB.selectedSlot = { starts_at: '2099-01-02T09:00:00Z' };
    ctx.DB.selSvc.name = 'Manicure';
    vm.runInContext(getFunction('submitBookingRequest'), ctx);
    await ctx.submitBookingRequest();
    assert.equal(calls[0].path, 'rpc/create_staff_booking');
    assert.equal(calls[0].body.p_employee, 'b');
    assert.equal(calls[0].body.p_service, 'svc');
    assert.equal(calls[0].body.p_status, 'pending');
    assert.equal(ctx.DB.pending[0].employee_id, 'b');
    assert.equal(calls[1], 'visits');
});

test('server conflict does not clear selection or invent a saved reservation', async () => {
    let message = '';
    const ctx = bookingContext({
        document: { getElementById: id => ({ value: id === 'booking-name' ? 'Anna' : '600123456' }) },
        TermifyCore: { ...core, fetchWithTimeout: async () => ({ ok: true, json: async () => ({ status: 'trusted', require_deposit: false }) }) },
        sb: { _req: async () => { throw Error('Termin jest już niedostępny'); } },
        toast: text => { message = text; }
    });
    ctx.DB.selTime = '10:00';
    ctx.DB.pending = [];
    ctx.DB.assignedEmployee = 'b';
    ctx.DB.selectedSlot = { starts_at: '2099-01-02T09:00:00Z' };
    vm.runInContext(getFunction('submitBookingRequest'), ctx);
    await ctx.submitBookingRequest();
    assert.equal(ctx.DB.pending.length, 0);
    assert.equal(ctx.DB.selTime, '10:00');
    assert.match(message, /niedostępny/);
});

test('guest from a salon link is sent to client login before starting a reservation', async () => {
    const events = [];
    const context = { currentUser: null, document: { querySelector: () => ({}) },
        showScreen: value => events.push(value), setLoginTab: role => events.push(role), toast() {} };
    vm.createContext(context);
    vm.runInContext(getFunction('startBooking'), context);
    await context.startBooking({ id: 'service' });
    assert.deepEqual(events, ['s-login', 'client']);
});

test('salon deep link restores authenticated session before loading the public salon', async () => {
    const events = [];
    const context = { localStorage: { getItem: key => key === 'termify_token' ? 'token' : null },
        sb: { h: {} }, SUPABASE_URL: 'https://example.test', SUPABASE_ANON: 'public',
        currentUser: null, checkSalonParam: async () => { events.push(context.currentUser?.id); return true; },
        TermifyCore: { fetchWithTimeout: async () => ({ ok: true, status: 200, json: async () => ({ id: 'signed-in-user' }) }) },
        showScreen() { throw Error('Should not show login'); }, toast() {} };
    vm.createContext(context);
    vm.runInContext(getFunction('restoreSession'), context);
    await context.restoreSession();
    assert.deepEqual(events, ['signed-in-user']);
    assert.equal(context.sb.h.Authorization, 'Bearer token');
});
test('call button opens the selected salon number with normalized tel URL', () => {
    const { context } = salonActionContext({ phone: '600 123 456' });
    context.contactSalon();
    assert.equal(context.window.location.href, 'tel:+48600123456');
});
test('map button opens an encoded actual address in the current navigation', () => {
    const address = 'Łódź, Piotrkowska 10 & 12';
    const { context } = salonActionContext({ name: 'Salon', addr: address });
    context.openSalonMap();
    const url = new URL(context.window.location.href);
    assert.equal(url.host, 'maps.apple.com');
    assert.equal(url.searchParams.get('q'), address);
});
test('missing or invalid contact details show feedback without navigation', () => {
    for (const salon of [null, { phone: '   ', addr: 'Polska' }, { phone: 'abc', addr: '  ' }]) {
        const { context, messages } = salonActionContext(salon);
        context.contactSalon();
        context.openSalonMap();
        assert.equal(context.window.location.href, '');
        assert.equal(messages.length, 2);
    }
    assert.ok(!app.includes("toast('Dzwonienie...')"));
    assert.ok(!app.includes("toast('Nawigacja...')"));
});

const discoverySalons = [
    { name: 'Studio A', addr: 'Łódź', type: 'beauty', tags: ['Pedicure'], services: [{ name: 'Manicure hybrydowy' }, { name: 'Przedłużanie rzęs' }] },
    { name: 'Studio B', addr: 'Warszawa', type: 'barber', services: [{ name: 'Strzyżenie męskie' }] },
    { name: 'Studio C', addr: 'Łódź', type: 'hair', services: [{ name: 'Koloryzacja włosów' }] },
    { name: 'Studio D', type: 'beauty', tags: ['Manicure'], services: [] }
];
test('service filters use actual offers rather than industry defaults', () => {
    assert.deepEqual(core.filterSalons(discoverySalons, '', 'Manicure').map(s => s.name), ['Studio A']);
    assert.equal(core.filterSalons(discoverySalons, '', 'Pedicure').length, 0);
    assert.deepEqual(core.filterSalons(discoverySalons, '', 'Rzęsy').map(s => s.name), ['Studio A']);
    assert.deepEqual(core.filterSalons(discoverySalons, '', 'Barber').map(s => s.name), ['Studio B']);
    assert.deepEqual(core.filterSalons(discoverySalons, '', 'Fryzjer').map(s => s.name), ['Studio B', 'Studio C']);
});
test('service category and text query combine and accept unaccented Polish', () => {
    assert.equal(core.filterSalons(discoverySalons, 'lodz rzes', 'Rzęsy').length, 1);
    assert.equal(core.filterSalons(discoverySalons, 'Warszawa', 'Manicure').length, 0);
    assert.equal(core.filterSalons(discoverySalons, 'hybrydowy').length, 1);
    assert.equal(core.filterSalons(discoverySalons, '').length, 4);
});
test('discovery loads and associates real service catalogs', async () => {
    const context = {
        window: {}, getIndustryEmoji: () => '',
        sb: { get: async table => table === 'salons'
            ? [{ id: 'a', name: 'Salon A' }, { id: 'b', name: 'Salon B' }]
            : [{ id: 's1', salon_id: 'b', name: 'Pedicure' }] }
    };
    vm.createContext(context);
    vm.runInContext(getFunction('loadClientSalons'), context);
    await context.loadClientSalons();
    assert.equal(context.window.REAL_SALONS[0].services.length, 0);
    assert.equal(context.window.REAL_SALONS[1].services[0].name, 'Pedicure');
});

test('calendar keys preserve local calendar day near midnight', () => {
    const date = new Date(2026, 11, 8, 0, 15);
    assert.equal(core.dateKey(date), '2026-12-08');
});
test('phones normalize Polish and international formats', () => {
    assert.equal(core.normalizePhone('600 123 456'), '+48600123456');
    assert.equal(core.normalizePhone('+44 7700 900123'), '+447700900123');
    assert.equal(core.normalizePhone('0048 600-123-456'), '+48600123456');
    assert.throws(() => core.normalizePhone('abc600123456'));
    assert.throws(() => core.normalizePhone('123'));
});
test('booking rejects past, invalid dates, invalid time and distant dates', () => {
    const now = new Date(2026, 11, 8, 10, 0);
    assert.equal(core.validateBooking('2026-12-08', '10:00', now), false);
    assert.equal(core.validateBooking('2026-12-08', '10:30', now), true);
    assert.equal(core.validateBooking('2027-02-30', '12:00', now), false);
    assert.equal(core.validateBooking('2026-12-09', '24:00', now), false);
    assert.equal(core.validateBooking('2027-05-01', '12:00', now), false);
});
test('single-flight prevents duplicate submissions and releases after failure', async () => {
    let calls = 0;
    let release;
    const pending = core.singleFlight('booking', async () => {
        calls++;
        await new Promise(resolve => { release = resolve; });
    });
    await core.singleFlight('booking', async () => { calls++; });
    assert.equal(calls, 1);
    release();
    await pending;
    await assert.rejects(core.singleFlight('booking', async () => { throw Error('failure'); }));
    await core.singleFlight('booking', async () => { calls++; });
    assert.equal(calls, 2);
});
test('timeouts abort once without retrying writes', async () => {
    const originalFetch = global.fetch;
    let calls = 0;
    global.fetch = (url, options) => {
        calls++;
        return new Promise((resolve, reject) => {
            options.signal.addEventListener('abort', () => {
                const error = new Error('timeout');
                error.name = 'AbortError';
                reject(error);
            });
        });
    };
    try {
        await assert.rejects(core.fetchWithTimeout('https://example.invalid', { method: 'POST' }, 5), /nie odpowiedział/);
        assert.equal(calls, 1);
    } finally { global.fetch = originalFetch; }
});
test('HTML escaping treats markup as text', () => {
    assert.equal(core.escapeHTML('<img src="x">&'), '&lt;img src=&quot;x&quot;&gt;&amp;');
});

function getFunction(name) {
    const start = app.indexOf('async function ' + name + '(');
    assert.ok(start >= 0);
    return app.slice(start, app.indexOf('\n}', start) + 2);
}

function accountContext(response) {
    const stored = new Map();
    const button = { disabled: false };
    const fields = {
        'account-edit-form': { isConnected: true, querySelector: () => button },
        'account-name': { value: 'New Name' }, 'account-phone': { value: '600123456' },
        'account-save-status': { textContent: '' }
    };
    const user = { id: 'my-user', email: 'me@example.com', user_metadata: { full_name: 'Before' } };
    const context = { currentUser: user, sessionEpoch: 0, SUPABASE_URL: 'https://example.com', SUPABASE_ANON: 'public',
        sb: { h: { Authorization: 'Bearer test' } }, initials: () => 'NN',
        localStorage: { setItem: (key, value) => stored.set(key, value) },
        document: { getElementById: id => fields[id] || null },
        TermifyCore: { ...core, fetchWithTimeout: response } };
    vm.createContext(context);
    vm.runInContext(getFunction('saveClientAccount'), context);
    return { context, stored, fields, user, button };
}

test('account save only commits after server success and normalizes phone', async () => {
    let payload;
    const setup = accountContext(async (url, options) => {
        assert.equal(options.method, 'PUT');
        payload = JSON.parse(options.body);
        return { ok: true, json: async () => ({ id: 'my-user', user_metadata: payload.data }) };
    });
    await setup.context.saveClientAccount();
    assert.equal(payload.data.phone, '+48600123456');
    assert.equal(setup.stored.get('termify_name'), 'New Name');
    assert.equal(setup.context.currentUser.user_metadata.full_name, 'New Name');
    assert.equal(setup.button.disabled, false);
});

test('failed account save leaves local identity untouched and allows retry', async () => {
    const setup = accountContext(async () => ({ ok: false, status: 500 }));
    await setup.context.saveClientAccount();
    assert.equal(setup.context.currentUser, setup.user);
    assert.equal(setup.stored.size, 0);
    assert.match(setup.fields['account-save-status'].textContent, /Nie udało/);
    assert.equal(setup.button.disabled, false);
});

test('account save ignores response after session changes', async () => {
    const setup = accountContext(async () => {
        setup.context.sessionEpoch++;
        return { ok: true, json: async () => ({ id: 'my-user', user_metadata: { full_name: 'New Name' } }) };
    });
    await setup.context.saveClientAccount();
    assert.equal(setup.stored.size, 0);
    assert.equal(setup.context.currentUser, setup.user);
});

test('profile photo saves per account only after successful account save', async () => {
    const setup = accountContext(async () => ({ ok: true, json: async () => ({ id: 'my-user', user_metadata: { full_name: 'New Name' } }) }));
    setup.context.clientPhotoKey = () => 'termify_avatar_my-user';
    setup.fields['account-edit-form'].dataset = { pendingPhoto: 'data:image/jpeg;base64,YQ==' };
    await setup.context.saveClientAccount();
    assert.equal(setup.stored.get('termify_avatar_my-user'), 'data:image/jpeg;base64,YQ==');
    assert.equal(setup.fields['account-edit-form'].dataset.pendingPhoto, undefined);
    const failure = accountContext(async () => ({ ok: false, status: 500 }));
    failure.fields['account-edit-form'].dataset = { pendingPhoto: 'data:image/jpeg;base64,YQ==' };
    await failure.context.saveClientAccount();
    assert.equal(failure.stored.size, 0);
    assert.equal(failure.fields['account-edit-form'].dataset.pendingPhoto, 'data:image/jpeg;base64,YQ==');
});

test('profile photo reads are isolated by user and reject unexpected URLs', () => {
    const stored = new Map([['termify_avatar_a', 'data:image/jpeg;base64,YQ=='], ['termify_avatar_b', 'https://other.example/photo']]);
    const context = { currentUser: { id: 'a' }, localStorage: { getItem: key => stored.get(key) } };
    vm.createContext(context);
    for (const name of ['clientPhotoKey', 'readClientPhoto']) {
        const start = app.indexOf('function ' + name + '(');
        vm.runInContext(app.slice(start, app.indexOf('\n}', start) + 2), context);
    }
    assert.equal(context.readClientPhoto(), 'data:image/jpeg;base64,YQ==');
    context.currentUser = { id: 'b' };
    assert.equal(context.readClientPhoto(), '');
    context.currentUser = null;
    assert.equal(context.readClientPhoto(), '');
});

test('account feeds filter by signed-in identity and escape message content', async () => {
    const panel = { isConnected: true, innerHTML: '', querySelectorAll: () => [] };
    const queries = [];
    const context = { currentUser: { id: 'my-user', email: 'me@example.com' }, sessionEpoch: 0,
        clientAccountShell: () => panel, TermifyCore: core, window: { REAL_SALONS: [] },
        sb: { get: async (table, query) => { queries.push([table, query]);
            return table === 'messages' ? [{ salon_id: 's1', content: '<script>bad</script>', created_at: '2026-12-01' }] : [];
        } } };
    vm.createContext(context);
    vm.runInContext(getFunction('openClientAccount'), context);
    await context.openClientAccount('notifications');
    assert.match(queries[0][1], /client_id=eq.my-user/);
    assert.match(panel.innerHTML, /&lt;script&gt;/);
    await context.openClientAccount('loyalty');
    assert.match(queries[1][1], /email=eq.me%40example.com/);
    assert.match(panel.innerHTML, /Nie masz jeszcze kart/);
});
function clientContext(patch) {
    const client = { id: 1, supabase_id: 'client-id', name: 'Before' };
    const fields = {
        'edit-client-id': '1', 'edit-client-fn': 'Anna', 'edit-client-ln': 'Nowak',
        'edit-client-phone': '600123456', 'edit-client-email': '',
        'edit-client-note': '', 'edit-client-visits': '3'
    };
    const context = {
        DB: { clients: [client], salon_id: 'salon-id' },
        document: { getElementById: id => ({ value: fields[id] || '' }) },
        TermifyCore: core, sb: { patch }, closeModal() {}, renderClients() {}, renderLoyalty() {}, toast() {}
    };
    vm.createContext(context);
    vm.runInContext(getFunction('saveEditClient'), context);
    return { client, context };
}
test('failed client save leaves previous record intact', async () => {
    const { client, context } = clientContext(async () => { throw Error('offline'); });
    await assert.rejects(context.saveEditClient(), /offline/);
    assert.equal(client.name, 'Before');
});
test('client edit applies only after server confirms write', async () => {
    let sent;
    const { client, context } = clientContext(async (...args) => { sent = args; });
    await context.saveEditClient();
    assert.equal(sent[0], 'clients');
    assert.equal(sent[1], 'client-id');
    assert.equal(client.name, 'Anna Nowak');
    assert.equal(client.phone, '+48600123456');
});
test('split resources are complete and all scripts parse', () => {
    new vm.Script(app);
    const html = fs.readFileSync(require.resolve('../Termify/app.html'), 'utf8');
    assert.match(html, /termify-core\.js/);
    assert.match(html, /termify-app\.js/);
    assert.match(html, /termify\.css/);
    assert.ok(!html.includes("toast('Dane usuniete.')"));
    assert.ok(!html.includes("toast('Link resetujący wysłany!')"));
});
test('logout clears account data and stops polling without deleting language preference', () => {
    const values = new Map([
        ['termify_token', 'old-token'], ['termify_refresh_token', 'old-refresh'],
        ['termify_profile', 'private'], ['termify_lang', 'pl'], ['salon_smsapi_token', 'private']
    ]);
    const database = { clients: [{ name: 'Private' }], salon_id: 'old', chats: { private: true } };
    let stopped = false;
    const context = {
        sessionEpoch: 0, currentUser: {}, currentSalon: {}, SUPABASE_ANON: 'public',
        sb: { h: {} }, DB: database, initialDatabaseState: JSON.stringify({ clients: [], salon_id: null }),
        localStorage: { removeItem: key => values.delete(key) },
        window: { _chatBadgeTimer: 123 }, clearInterval: () => { stopped = true; },
        document: { querySelectorAll: () => [] }, closeSimpleModal() {}
    };
    vm.createContext(context);
    const start = app.indexOf('function clearSession()');
    vm.runInContext(app.slice(start, app.indexOf('\n}', start) + 2), context);
    context.clearSession();
    assert.equal(context.sessionEpoch, 1);
    assert.equal(values.has('termify_token'), false);
    assert.equal(values.has('termify_profile'), false);
    assert.equal(values.get('termify_lang'), 'pl');
    assert.equal(database.clients.length, 0);
    assert.equal(database.salon_id, null);
    assert.equal(database.chats, undefined);
    assert.equal(stopped, true);
});
test('failed reservation policy lookup never creates a booking', async () => {
    let calls = 0;
    let message;
    const context = {
        document: { getElementById: id => ({ value: id === 'booking-name' ? 'Anna' : '600123456' }) },
        TermifyCore: { ...core, validateBooking: () => true, fetchWithTimeout: async () => {
            calls++; return { ok: false };
        } },
        DB: { selSvc: { name: 'Service' }, selDate: '2027-01-01', selTime: '12:00', activeSalon: { id: 'salon' } },
        toast: value => { message = value; }
    };
    vm.createContext(context);
    vm.runInContext(getFunction('submitBookingRequest'), context);
    await context.submitBookingRequest();
    assert.equal(calls, 1);
    assert.match(message, /zasad salonu/);
});
