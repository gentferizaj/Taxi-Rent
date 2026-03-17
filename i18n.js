/**
 * i18n.js - Global Internationalization for CityRide
 * Handles EN/SQ translations via data-attributes
 */

const translations = {
    // We can put larger blocks here if needed, 
    // but the data-en/data-sq approach is more flexible for the existing HTML.
};

function setLang(lang) {
    document.documentElement.lang = lang;

    // 1. Update text content
    document.querySelectorAll('[data-en]').forEach(el => {
        const val = el.getAttribute('data-' + lang);
        if (val) el.innerHTML = val;
    });

    // 2. Update placeholders
    document.querySelectorAll('[data-en-placeholder]').forEach(el => {
        const val = el.getAttribute('data-' + lang + '-placeholder');
        if (val) el.placeholder = val;
    });

    // 3. Update toggle buttons UI
    document.querySelectorAll('.lang-btn').forEach(btn => {
        btn.classList.toggle('active', btn.textContent.toLowerCase() === lang);
    });

    // 4. Update dynamic elements (custom events)
    const event = new CustomEvent('languageChanged', { detail: { lang } });
    window.dispatchEvent(event);

    // 5. Save preference
    localStorage.setItem('preferredLang', lang);
}

// Auto-initialize on every page load
document.addEventListener('DOMContentLoaded', () => {
    const savedLang = localStorage.getItem('preferredLang') || 'en';
    if (savedLang !== 'en') {
        // small delay to ensure any JS-rendered content is ready or has listeners
        setTimeout(() => setLang(savedLang), 10);
    }
});
