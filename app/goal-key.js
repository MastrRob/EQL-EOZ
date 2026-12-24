import { watchKey } from './mob-watch.js';
// "The ghoul arch magus", "a singed scroll" and "Singed Scroll" are matched without the article.
export const goalKey = name => watchKey(name).replace(/^(?:an?|the) /, '').replace(/\s\+\d{1,2}$/, '').replace(/\*$/, '');
