// The item card at the mouse (desktop/item-card-host.cjs): the same item box as
// everywhere else, then how it compares with what you wear.
import { catalogItemboxMarkup } from './catalog-itembox.js';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

export function itemCardMarkup(card) {
    if (!card?.item) return '';
    const changes = (Array.isArray(card.changes) ? card.changes : []).slice(0, 16);
    const compare = card.versus || changes.length ? `<div class="card-compare"><div>Compared with ${escapeHtml(card.versus || 'an empty slot')}</div>${changes.length ? `<p>${changes.map(change => `<span class="${change.gain ? 'is-gain' : 'is-loss'}">${escapeHtml(change.text)}</span>`).join(' ')}</p>` : '<p>No difference in stats</p>'}${card.review ? '<small>Some effects or values are not counted here.</small>' : ''}</div>` : '';
    return catalogItemboxMarkup(card.item) + compare;
}
export function mountItemCard({ document = globalThis.document, api = globalThis.eyeOfZommItemCard } = {}) {
    const root = document.getElementById('item-card');
    function receive(state) {
        if (!state?.card) return;
        document.documentElement.style.setProperty('--font-scale', String(state.card.fontScale || 1));
        root.innerHTML = itemCardMarkup(state.card);
        const box = root.getBoundingClientRect();
        void api?.size?.({ serial:state.serial, width:box.width, height:box.height });
    }
    api?.onState?.(receive);
    void api?.getState?.().then(receive).catch(() => {});
    return { receive };
}
if (globalThis.document?.getElementById('item-card')) mountItemCard();
