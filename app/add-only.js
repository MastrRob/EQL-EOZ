// Zomm may add to the wiki, never take away. An edit is only allowed when everything the page said
// before is still there, in the same order. Blanks such as "?" may be filled in.
const BLANK = String.raw`(?:\?|none|unknown|n\/?a)`;
const blankField = new RegExp(String.raw`(\|[ \t]*[\w ]+=[ \t]*)(?:\r?\n[ \t]*)?(?:<ul>\s*<li>\s*${BLANK}\s*<\/li>\s*<\/ul>|(?:[*#][ \t]*)?${BLANK})[ \t]*(?=\r?\n\s*(?:\||\}\})|\}\}|\|[ \t]*[\w ]+=)`, 'gi');
const blankCell = new RegExp(String.raw`(\n\|[ \t]*)${BLANK}[ \t]*(?=\r?\n(?:\|-|!|\|\}))`, 'gi');
const words = text => String(text ?? '').replace(blankField, '$1').replace(blankCell, '$1').match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];

// The first piece of `before` that `after` no longer has, or '' when nothing was lost.
export function lostByEdit(before, after) {
    const old = words(before), next = words(after); let at = 0;
    for (let index = 0; index < old.length; index++) {
        while (at < next.length && next[at] !== old[index]) at++;
        if (at >= next.length) return old.slice(Math.max(0, index - 3), index + 5).join(' ').slice(0, 80) || '?';
        at++;
    }
    return '';
}
export const addOnlyMessage = title => `${String(title || 'This page').slice(0, 120)}: this edit would remove or change something already on the wiki, so Zomm will not publish it. Zomm only adds. If the wiki is wrong, change it there yourself.`;
