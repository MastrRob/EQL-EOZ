// Alert banner renderer: draws the one alert pushed by the native host.
export function bannerView(state, now = Date.now()) {
    const alert = state?.alert;
    if (!alert || (alert.expiresAt && alert.expiresAt <= now)) return null;
    const left = alert.expiresAt ? Math.max(1, Math.ceil((alert.expiresAt - now) / 1000)) : 0;
    return { id:String(alert.id || ''), label:String(alert.label || ''), long:String(alert.label || '').length > 26, note:[alert.note, left ? `clears in ${left}s` : ''].filter(Boolean).join(' · ') };
}
export function mountBanner({ document = globalThis.document, api = globalThis.eyeOfZommBanner, now = () => Date.now(), setInterval = globalThis.setInterval } = {}) {
    const $ = id => document.getElementById(id);
    let state = null, shown = '';
    function render() {
        const view = bannerView(state, now()), banner = $('banner');
        banner.hidden = !view;
        if (!view) { shown = ''; return; }
        document.documentElement.style.setProperty('--scale', String(state.fontScale || 1));
        $('banner-label').textContent = view.label; $('banner-note').textContent = view.note; banner.classList.toggle('is-long', view.long);
        if (shown !== view.id) { shown = view.id; banner.style.animation = 'none'; void banner.offsetWidth; banner.style.animation = ''; }
    }
    const receive = next => { state = next; render(); };
    api?.onState?.(receive);
    void api?.getState?.().then(receive).catch(() => {});
    setInterval(render, 250);
    return { receive, render };
}
if (globalThis.document?.getElementById('banner')) mountBanner();
