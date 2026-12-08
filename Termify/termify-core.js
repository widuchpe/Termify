/* Shared, framework-independent rules. Also exercised by the Node regression checks. */
(function (root) {
    "use strict";
    function dateKey(date = new Date()) {
        if (Number.isNaN(date.getTime())) throw new Error("Nieprawidłowa data.");
        return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    }
    function normalizePhone(value) {
        const input = String(value).trim();
        if (!/^[+\d\s()-]+$/.test(input)) throw new Error("Podaj poprawny numer telefonu.");
        let digits = input.replace(/\D/g, "");
        if (input.startsWith("00")) digits = digits.slice(2);
        else if (!input.startsWith("+") && digits.length === 9) digits = "48" + digits;
        if (!/^[1-9]\d{7,14}$/.test(digits)) throw new Error("Podaj numer telefonu z numerem kierunkowym.");
        return "+" + digits;
    }
    function validateBooking(date, time, now = new Date()) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(time)) return false;
        const [year, month, day] = date.split("-").map(Number);
        const [hour, minute] = time.split(":").map(Number);
        if (hour > 23 || minute > 59) return false;
        const value = new Date(year, month - 1, day, hour, minute);
        const limit = new Date(now);
        limit.setMonth(limit.getMonth() + 3);
        return dateKey(value) === date && value > now && value <= limit;
    }
    function futureBookingTimes(date, times, now = new Date()) {
        return times.filter(time => validateBooking(date, time, now));
    }
    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]);
    }
    async function fetchWithTimeout(url, options = {}, milliseconds = 20000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), milliseconds);
        try {
            return await fetch(url, { ...options, signal: controller.signal });
        } catch (error) {
            if (error.name === "AbortError") throw new Error("Serwer nie odpowiedział na czas. Sprawdź stan operacji przed ponowieniem.");
            throw new Error("Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.");
        } finally {
            clearTimeout(timer);
        }
    }
    async function singleFlight(key, operation) {
        if (inFlight.has(key)) return;
        inFlight.add(key);
        try { return await operation(); }
        finally { inFlight.delete(key); }
    }
    function normalizeSearch(value) {
        return String(value ?? "").toLocaleLowerCase("pl").normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").trim();
    }
    function filterSalons(salons, query = "", category = "") {
        const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
        const selected = normalizeSearch(category);
        const aliases = {
            manicure: ["manicure"], pedicure: ["pedicure"], rzesy: ["rzes"],
            brwi: ["brwi"], barber: ["brod", "golen", "barber", "strzyzenie mes"],
            fryzjer: ["strzyz", "farbow", "koloryzac", "keratyn", "ondulac", "wlos", "fryz"]
        };
        return salons.filter(salon => {
            const names = (salon.services || []).map(service => normalizeSearch(service.name));
            const haystack = normalizeSearch([salon.name, salon.addr, ...names].join(" "));
            const matchesCategory = !selected || names.some(name =>
                (aliases[selected] || [selected]).some(term => name.includes(term))) ||
                (selected === "barber" && salon.type === "barber" && names.length > 0) ||
                (selected === "fryzjer" && salon.type === "hair" && names.length > 0);
            return matchesCategory && terms.every(term => haystack.includes(term));
        });
    }
    const inFlight = new Set();
    const api = { filterSalons, normalizeSearch, dateKey, normalizePhone, validateBooking, futureBookingTimes, escapeHTML, fetchWithTimeout, singleFlight };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.TermifyCore = api;
})(globalThis);
