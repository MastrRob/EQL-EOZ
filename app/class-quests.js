// Class quests worth doing that the game's Collections do not cover, from the EverQuest Legends Wiki.
// The first group has its steps; for the rest Zomm only knows the quest and links to its page.
import { CLASS_NAMES } from './collections.js';
const page = name => `https://eqlwiki.com/${encodeURIComponent(name.replace(/ /g, '_')).replace(/%3A/g, ':')}`;
const FIGHTERS = ['Warrior', 'Rogue', 'Monk', 'Paladin', 'Shadow Knight', 'Cleric', 'Ranger', 'Bard', 'Beastlord', 'Berserker'];
const quest = (id, title, link, classes, level, reward, steps, notes = '') => ({ id:`quest-${id}`, title, page:page(link), classes, level, reward, ordered:false, notes, steps:steps.map(([act, who, zone, gives = '', uses = []]) => ({ act, who, zone, gives, uses })) });
const linked = (title, link, classes, reward = '', level = 0) => ({ ...quest(link.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title, link, classes, level, reward ? [reward] : [], [['do the quest', '', '', reward]]), linkOnly:true });
export const CLASS_QUESTS = [
    quest('glamour', 'Rod of Insidious Glamour', 'Rod of Insidious Glamour Quest', ['Enchanter'], 25, ['Rod of Insidious Glamour'], [
        ['kill', 'a froglok priest', 'Upper Guk', 'Golden Rod'], ['kill', 'a shadowed man', '', 'Shining Stone'], ['give', 'Cynthia', 'Rathe Mountains', 'Glamour Stone', ['Shining Stone']], ['give', 'Tarn Visilin', 'High Keep', 'Glowing Glamour Stone', ['Glamour Stone']],
        ['give', 'Sultin', 'The Temple of Solusek Ro', 'Rod of Insidious Glamour', ['Golden Rod', 'Glowing Glamour Stone']]], 'Cynthia and Tarn Visilin each want 5 platinum too. Get Sultin to Amiable first, or you can lose both items.'),
    quest('stein', 'Stein of Moggok', 'Exotic Drinks', CLASS_NAMES, 4, ['Stein of Moggok'], [
        ['buy from', 'Cleonae Kalen', 'Ocean of Tears', 'Kiola Nut'], ['give 3 Honeycomb and 3 platinum to', 'Kizzie Mintopp', 'Rivervale', 'Honey Jum'], ["give Innoruuk's Kiss of Death to", 'Sinnkin Highbrow', 'Erudin', "Erud's Tonic"], ['find', '', 'North Qeynos', 'Koalindl Fish'],
        ['give', 'Gregor Nasin', 'East Freeport', 'Barkeep Compendium', ['Kiola Nut', 'Honey Jum', 'Koalindl Fish', "Erud's Tonic"]], ['give', 'Clurg', 'Oggok', 'Stein of Moggok', ['Barkeep Compendium']]], 'The Koalindl Fish can come from more than one place; see the wiki.'),
    quest('langseax', 'Langseax', 'Langseax Quest', ['Warrior'], 20, ['Langseax', 'Langseax of the Wolves'], [
        ["do the Lion Meat Shipment quest of Teria O'Danos", '', 'Halas', 'Lion Delight'], ['give', 'Iceberg', 'Everfrost Peaks', 'Sweaty Shirt', ['Lion Delight']], ['give', 'Frostbite', 'West Karana', '', ['Sweaty Shirt']], ['kill', 'Paglan / Basil', 'West Karana', 'Barbarian Head'],
        ['give', 'Renth McLanis', 'Halas', 'Langseax', ['Barbarian Head']]], 'Needs Kindly with Wolves of the North. The wiki says Frostbite does not track the murderer in EQL, so bring tracking. Basil’s head gives the Langseax, Paglan’s the Langseax of the Wolves.'),
    quest('solvedi', 'Solvedi Scimitar', 'Solvedi Scimitar Quest', ['Druid'], 25, ['Solvedi Scimitar'], [
        ['kill', 'Groi Gutblade', 'South Karana', 'Lionhide Backpack'], ['kill', 'Timbur the Tiny', 'North Karana', 'Giant Laceless Sandal'], ['give', 'Solvedi Aldeberan', 'Rathe Mountains', 'Solvedi Scimitar', ['Lionhide Backpack', 'Giant Laceless Sandal']]],
        'Talk to Solvedi until he offers his blade before you hand anything over, or the items are lost.'),
    quest('opolla', 'Paw of Opolla', 'Paw of Opolla Quest', ['Cleric', 'Druid', 'Shaman'], 29, ['Paw of Opolla'], [
        ['kill', 'Vin Moltor', 'Qeynos Aqueducts', 'Severed Paw'], ['kill', 'Gynok Moltor', 'Befallen', 'Platinum Ring'], ['kill', 'Gynok Moltor', 'Befallen', 'Gold Ring'], ['kill', 'Gynok Moltor', 'Befallen', 'Copper Ring'], ['pick up at the bottom of the pit', '', 'Blackburrow', 'Silver Ring'],
        ['combine', '', '', 'Paw of Opolla', ['Severed Paw', 'Platinum Ring', 'Gold Ring', 'Copper Ring', 'Silver Ring']]], 'The wiki says this quest was changed several times for EQL.'),
    quest('vanear', 'Testament of Vanear', 'Testament of Vanear Quest', CLASS_NAMES, 15, ['Testament of Vanear'], [
        ['kill', 'Dyllin Starsine', 'Highpass Hold', 'Page 30 of a Book'], ['buy cards (4 gold each) until you get a Jester, then hand it to', 'Moodoro Finharn', 'North Qeynos', 'Page 34 of a Book'], ['pay 2 gold for the book, then combine both pages in it', '', 'North Qeynos', 'Testament of Vanear', ['Page 30 of a Book', 'Page 34 of a Book']]],
        'Dyllin is on a 7 hour timer. Handing the finished book to Rarnan Lapice in Erudin ends the quest and you lose it.'),
    quest('hero-bracers', 'Hero Bracers', 'Hero Bracers Quest', FIGHTERS, 30, ['Hero Bracers'], [
        ['kill', 'Nomala', "Erud's Crossing", 'Pen Key No. 7'], ['give', 'Grahan Rothkar', 'South Qeynos', '', ['Pen Key No. 7']], ['kill', 'a Minotaur Hero', 'Steamfont Mountains', 'Minotaur Hero Shackles'], ['give', 'Grahan Rothkar', 'South Qeynos', 'Hero Bracers', ['Minotaur Hero Shackles']]],
        'Needs Amiable with Steel Warriors. The Minotaur Hero is very rare; minotaur slavers hold his spot.'),
    quest('flux', 'Staff of Temperate Flux', 'Staff of Temperate Flux Quest', ['Wizard'], 30, ['Staff of Temperate Flux'], [
        ['give Romar Sunto a Lambent Stone', '', 'The Temple of Solusek Ro', 'Darkwood Staff'], ['kill', 'an inferno goblin wizard', "Solusek's Eye", 'Heart of Fire'], ['kill', 'a goblin wizard', 'The Permafrost Caverns', 'Heart of Frost'], ['kill', 'a stone skeleton', 'Lake Rathetear', 'Rod of Bone'],
        ['give', 'Gardern', 'The Temple of Solusek Ro', 'Staff of Temperate Flux', ['Darkwood Staff', 'Heart of Fire', 'Heart of Frost', 'Rod of Bone']]]),
    quest('words', 'Words of Darkness', 'Words of Darkness Quest', ['Necromancer'], 35, ['Words of Darkness'], [
        ['kill', 'a shadowed man', '', 'Shadowed Book'], ['give', 'Vurgo', 'The Temple of Solusek Ro', 'Note', ['Shadowed Book']], ['kill', 'Cyanelle', 'Lake Rathetear', 'Book of Darkness'], ['kill', 'an icy goblin', 'The Permafrost Caverns', 'Book of Frost'],
        ['give', 'Vurgo', 'The Temple of Solusek Ro', 'Words of Darkness', ['Note', 'Book of Darkness', 'Book of Frost']]], 'The last hand-in also takes 300 gold.'),
    quest('trueshot', 'Trueshot Longbow', 'Trueshot Longbow Quest', ['Ranger'], 8, ['Trueshot Longbow'], [
        ['talk to', 'Maesyn Trueshot', 'Greater Faydark', 'Material Pack'], ['give 2 Tumpy Tonics (twice) to', 'Trantor Everhot', 'North Kaladim', 'Dwarven Wire'], ['give a Small Lantern to', 'Jyle Windshot', 'West Freeport', 'Wooden Shards'], ['collect', '', '', 'Spiderling Silk'], ['kill', 'a rogue clockwork', 'Steamfont Mountains', 'Micro Servo'],
        ['combine in the Material Pack', '', '', 'Pack of Materials', ['Dwarven Wire', 'Wooden Shards', 'Spiderling Silk', 'Micro Servo']], ['give', 'Maesyn Trueshot', 'Greater Faydark', 'Treant Bow Staff', ['Pack of Materials']], ['combine in a Fletching Kit, with a Micro Servo, Dwarven Wire and Planing Tool', '', '', 'Trueshot Longbow', ['Treant Bow Staff']]],
        'The last combine is trivial at 235 fletching and can fail.'),
    quest('jboots', "Journeyman's Boots", "Journeyman's Boots Quest", CLASS_NAMES, 32, ["Journeyman's Boots"], [
        ['kill', 'an ancient cyclops', 'Southern Desert of Ro', 'Ring of the Ancients'], ['kill', 'a shadowed man', '', 'Shadowed Rapier'], ['give', 'Hasten Bootstrutter', 'Rathe Mountains', "Journeyman's Boots", ['Ring of the Ancients', 'Shadowed Rapier']]],
        'He also wants 3,250 gold, in gold, all in one trade. The cyclops can be in Ocean of Tears too, and Drelzna in Najena drops the boots outright.'),
    // Any class
    linked('Werewolf Skin Cloak', 'Werewolf Skin Cloak Quest', CLASS_NAMES, 'Werewolf Skin Cloak', 32), linked('Darkwood Staff', 'Darkwood Staff Quest', CLASS_NAMES, 'Darkwood Staff', 35), linked('White Dragonscale Cloak', 'White Dragonscale Cloak Quest', CLASS_NAMES, 'White Dragonscale Cloak', 45),
    linked('Gem Inlaid Gauntlets', 'Gem Inlaid Gauntlets Quest', CLASS_NAMES, 'Gem Inlaid Gauntlets', 30), linked('The Skull of Torture', "Mirgon Dower's Head", CLASS_NAMES, 'The Skull of Torture', 20),
    // Several classes
    linked('Mystic Cloak', 'The Mystic Cloak', ['Necromancer', 'Wizard', 'Magician', 'Enchanter'], 'Mystic Cloak', 30), linked('Aegis of Life', 'Aegis of Life Quest', ['Cleric', 'Paladin'], 'Aegis of Life', 35), linked('Bonethunder Staff', 'Bonethunder Staff', ['Cleric', 'Paladin'], 'Bonethunder Staff', 20),
    linked('Electrum-Bladed Wakizashi', 'Vampire Teeth', ['Warrior', 'Paladin', 'Ranger', 'Shadow Knight', 'Bard', 'Rogue'], 'Electrum-Bladed Wakizashi', 32), linked('Red Dragonscale Armor', 'Red Dragonscale Armor', ['Warrior', 'Paladin', 'Ranger', 'Shadow Knight', 'Bard', 'Rogue'], 'Red Dragonscale Armor', 45),
    linked('Wurmslayer', 'Dragon Scales', ['Warrior', 'Paladin', 'Ranger', 'Shadow Knight'], 'Wurmslayer', 45), linked('Reaper of the Dead or Ring of the Dead', 'Thex Mallet', ['Shadow Knight', 'Necromancer'], '', 20),
    // One class
    linked('Lambent armor', 'Lambent Armor Quests', ['Bard']), linked("Fabian's Strings", "Fabian's Strings", ['Bard']), linked('Armor of the Priest', 'Armor of the Priest Quests', ['Cleric']), linked('Shield of the Devout', 'Shield of the Devout Quest', ['Cleric']),
    linked('Jagged Pine Crook', 'Jagged Pine Crook Staff', ['Druid']), linked('Incandescent armor', 'Incandescent Armor Quests', ['Enchanter']), linked('Coin of Tash (Tashania)', 'Coin of Tash (Tashania)', ['Enchanter']),
    linked('Circlet of Mist', 'Circlet of Mist Quest', ['Magician']), linked('Clay Bracelet', 'Clay Bracelet Quest', ['Magician']), linked('Earthen Boots', 'Earthen Boots Quest', ['Magician']), linked('Robe of the Elements', 'Robe of the Elements Quest', ['Magician']),
    linked('Broom of Trilon', 'Broom of Trilon Quest', ['Magician']), linked('Shovel of Ponz', 'Shovel of Ponz Quest', ['Magician']), linked('Stein of Ulissa', 'Stein of Ulissa Quest', ['Magician']), linked('Torch of Alna', 'Torch of Alna Quest', ['Magician']),
    linked('The Treant Fists', 'The Treant Fists', ['Monk']), linked('Sashes (Freeport)', 'Monk Sash Quests', ['Monk']), linked('Headbands (Qeynos)', 'Monk Headband Quests', ['Monk']), linked('Shackles (Iksar)', 'Monk Shackle Quests', ['Monk']),
    linked('Shadowbound armor', 'Shadowbound Armor Quests', ['Necromancer']), linked('Skullcaps (Iksar)', 'Necromancer Skullcap Quests', ['Necromancer']), linked('Armor of Ro', 'Armor of Ro Quests', ['Paladin']), linked('The Sword of Nobility (Ghoulbane)', 'The Sword of Nobility', ['Paladin']), linked('The Fiery Avenger', 'The Fiery Avenger', ['Paladin']),
    linked('Ivy Etched armor', 'Ivy Etched Armor Quests', ['Ranger']), linked('Rain Caller', 'Rain Caller Quest', ['Ranger'], 'Rain Caller'), linked('Burning Rapier', 'Rogue Redemption', ['Rogue'], 'Burning Rapier'),
    linked('Darkforge armor', 'Darkforge Armor Quests', ['Shadow Knight']), linked("Crusader's Tests (Iksar)", "Crusader's Tests", ['Shadow Knight']), linked('Totemic armor', 'Totemic Armor Quests', ['Shaman']), linked('Skull quests (Iksar)', 'Shaman Skull Quests', ['Shaman']),
    linked('Crafted armor', 'Crafted Armor Quests', ['Warrior']), linked('Trooper Scale armor (Iksar)', 'Trooper Scale Armor', ['Warrior']), linked('Pikes (Iksar)', 'Warrior Pike Quests', ['Warrior']),
    linked('Runescale Cloak', 'Runescale Cloak Quest', ['Wizard']), linked("Tishan's Kilt", "Tishan's Kilt Quest", ['Wizard']), linked('Acumen Mask', 'Acumen Mask Quest', ['Wizard']), linked('Weeping Wand', 'Weeping Wand Quest', ['Wizard'])
];
export const questsFor = (classes, { shared = true } = {}) => CLASS_QUESTS.filter(entry => entry.classes === CLASS_NAMES ? shared : entry.classes.some(name => classes.includes(name)))
    .sort((a, b) => Number(a.classes === CLASS_NAMES) - Number(b.classes === CLASS_NAMES) || Number(Boolean(a.linkOnly)) - Number(Boolean(b.linkOnly)) || a.level - b.level);
