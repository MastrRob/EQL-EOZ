// Epic and key quests as short checklists, compiled from the EverQuest Legends Wiki
// (each quest links to its page). Warrior, Druid, Enchanter and the two Kunark keys run
// in order; the other classes list what has to be collected. A step is
// [what to do, who, zone, what you get, what you hand over]. Several mobs are split by " / ".
const page = name => `https://eqlwiki.com/${name}`;
const quest = (id, title, link, reward, ordered, steps, notes = '') => ({ id, title, page:page(link), reward, ordered, notes, steps:steps.map(([act, who, zone, gives = '', uses = []]) => ({ act, who, zone, gives, uses })) });
const GUK = 'The Ruins of Old Guk', KARNOR = "Karnor's Castle", LOIO = 'Lake of Ill Omen', PURE = ['Chilled Tundra Root', 'Speckled Molded Mushroom', 'Sweetened Mudroot', 'Ripened Heartfruit'];
const forage = [['forage', '', 'Everfrost Peaks', PURE[0]], ['forage', '', 'Innothule Swamp', PURE[1]], ['forage', '', 'Misty Thicket', PURE[2]], ['forage', '', 'Greater Faydark', PURE[3]]];

export const EPICS = [
    quest('Druid', 'Druid epic', 'Druid_Epic_Quest', ["Nature Walkers Scimitar", "Nature Walker's Scimitar"], true, [
        ['talk to', 'Telin Darkforest', 'The Burning Wood', 'Worn Note'],
        ['give', 'Faelin Bloodbriar', 'Greater Faydark', "Faelin's Ring", ['Worn Note']],
        ['give', "Giz X`Tin", 'Kithicor Forest', 'Dark Metal Coin', ["Faelin's Ring"]],
        ['give', 'Telin Darkforest', 'The Burning Wood', 'Worn Dark Metal Coin', ['Dark Metal Coin']],
        ['give', 'Althele', 'East Karana', 'Braided Grass Amulet', ['Worn Dark Metal Coin']],
        ['show the amulet to', 'Sionae, Nuien, then Teloa', 'East Karana', '', ['Braided Grass Amulet']],
        ['kill', 'Dark Elf Corruptor', 'East Karana', 'Fleshbound Tome'],
        ['give', 'Althele', 'East Karana', 'Earth Stained Note', ['Fleshbound Tome']],
        ['give', 'Ella Foodcrafter', 'Misty Thicket', 'Shiny Tin Bowl', ['Earth Stained Note']],
        ...forage,
        ['combine in the bowl', '', '', 'Hardened Mixture', [...PURE, 'Shiny Tin Bowl']],
        ['talk to', 'Alrik Farsight', 'Timorous Deep', 'Crushed Pot'],
        ['give', 'Farios Elianos', 'Southern Felwithe', 'Grocery List', ['Crushed Pot']],
        ['give', 'Merchant Nora', 'Northern Felwithe', 'Bag of Provisions', ['Grocery List']],
        ['give', 'Farios Elianos', 'Southern Felwithe', 'Receipt', ['Bag of Provisions']],
        ['give', 'Alrik Farsight', 'Timorous Deep', 'Ancient Pattern', ['Receipt']],
        ['forage', '', "Tomar's Terrorfields", 'Rose of Firiona'],
        ['give', 'Merdan Fleetfoot', 'Surefall Glade', 'Wood Painting', ['Rose of Firiona']],
        ['give the skeleton', 'a human skeleton', 'Frontier Mountains', 'Silver Chained Locket', ['Wood Painting']],
        ['give', 'Niera Farbreeze', 'Surefall Glade', 'Platinum Speckled Powder', ['Silver Chained Locket']],
        ['kill', 'a black reaver', 'City of Mist', 'Jade Reaver'],
        ['give', 'Kinlo Strongarm', 'North Kaladim', 'Enchanted Clay', ['Jade Reaver']],
        ['combine at a pottery wheel', '', '', 'Runecrested Bowl', ['Ancient Pattern', 'Platinum Speckled Powder', 'Enchanted Clay']],
        ['give', 'Ella Foodcrafter', 'Misty Thicket', 'Softly Glowing Stone', ['Hardened Mixture', 'Runecrested Bowl']],
        ['kill', 'Drusella Sathir', KARNOR, 'Pulsing Green Stone'],
        ['give', 'Foloal Stormforest', "Tomar's Terrorfields", 'Warmly Glowing Stone', ['Pulsing Green Stone', 'Softly Glowing Stone']],
        ['give', 'Ella Foodcrafter', 'Misty Thicket', 'Elaborate Scimitar', ['Warmly Glowing Stone']],
        ['kill', 'corrupted wooly mammoth', 'Everfrost Peaks', 'Chunk of Tundra'],
        ['kill', 'corrupted shaman', 'Lake Rathetear', 'Clean Lakewater'],
        ['kill', 'corrupted hill giant', 'Rathe Mountains', 'Ancient Rock'],
        ['give', 'a withered treant', 'North Karana', 'Warm Pulsing Treant Heart', ['Chunk of Tundra', 'Clean Lakewater', 'Ancient Rock']],
        ['give', 'Yeka Ias', 'South Karana', 'Cleansed Spirit of Antonica', ['Warm Pulsing Treant Heart']],
        ['kill', 'corrupted seahorse', 'Kedge Keep', 'Kedge Cave Crystals'],
        ['kill', 'corrupted seafury cyclops', 'Ocean of Tears', 'Ocean of Tears Seavines'],
        ['kill', 'corrupted brownie', 'Lesser Faydark', 'Green Heartwood Branch'],
        ['give', 'a pained unicorn', 'Lesser Faydark', 'Gleaming Unicorn Horn', ['Kedge Cave Crystals', 'Ocean of Tears Seavines', 'Green Heartwood Branch']],
        ['give', 'Silox Azrix', "Ak'Anon", 'Cleansed Spirit of Faydwer', ['Gleaming Unicorn Horn']],
        ['kill', 'Ulump Pujluk', 'The Swamp of No Hope', 'Froglok Essence'],
        ['kill', 'corrupted gorilla', 'The Emerald Jungle', 'Green Tree Bark'],
        ['kill', 'corrupted barracuda', LOIO, 'Pure Lakewater'],
        ['kill', 'Faydedar', LOIO, 'Pod of Seawater'],
        ['give', 'Nekexin Virulence', 'The Overthere', 'Cleansed Spirit of Kunark', ['Froglok Essence', 'Pod of Seawater', 'Green Tree Bark', 'Pure Lakewater']],
        ['give', 'Xanuusus', 'North Karana', 'Nature Walkers Scimitar', ['Elaborate Scimitar', 'Cleansed Spirit of Antonica', 'Cleansed Spirit of Faydwer', 'Cleansed Spirit of Kunark']]
    ], 'The wiki disagrees with itself on the Pulsing Green Stone: its checklist says Drusella Sathir, its walkthrough says Venril Sathir. Most “corrupted” animals appear only after you kill the “tainted” ones.'),
    quest('Enchanter', 'Enchanter epic', 'Enchanter_Epic_Quest', ['Staff of the Serpent'], true, [
        ['kill', 'the ghoul arch magus', GUK, 'Shining Metallic Robes'],
        ['give', 'Rilgor Plegnog', "Ak'Anon", 'Mechanical Pen', ['Shining Metallic Robes']],
        ['talk to', 'Reania Jukle', 'Qeynos Aqueducts', 'Empty Ink Vial'],
        ['charm and give', 'a ghoul scribe', GUK, 'Ink of the Dark', ['Empty Ink Vial']],
        ['buy', '', 'an enchanter guild', 'Quill'], ['buy', '', 'an enchanter guild', 'Piece of Parchment'],
        ['give Chrislin Baker the quill and parchment, then kill', 'Thrackin Griften', 'West Karana', 'White Paper', ['Quill', 'Piece of Parchment']],
        ['give', 'Stofo Olan', 'Erudin', 'Copy of Notes', ['Ink of the Dark', 'Mechanical Pen', 'White Paper']],
        ['give', 'Jeb Lumsed', 'The Burning Wood', "Jeb's Seal", ['Copy of Notes']],
        ['kill', 'Vessel Drozlin', 'Cabilis', 'Xolion Rod'],
        ['kill', 'Verina Tomb', 'Neriak', "Innoruuk's Word"],
        ['kill', 'Prince Selrach Di`Zok', 'Chardok', 'Head of a Prince'],
        ['give', 'Joren Nobleheart', 'Southern Felwithe', 'Chalice of Kings', ['Head of a Prince']],
        ['ground spawn', '', 'Oggok', 'Large Muddy Sandals'],
        ['give', 'Bozlum Blossom', 'Oggok', 'Snow Blossoms', ['Large Muddy Sandals']],
        ['combine in the bag, then give', "Modani Qu`Loni", 'The Overthere', '1st Piece of Staff', ['Chalice of Kings', 'Xolion Rod', 'Snow Blossoms', "Innoruuk's Word"]],
        ['kill', 'Cazel', 'The Oasis of Marr', 'Spoon'],
        ['ground spawn', '', 'The Overthere', 'The One Key'],
        ['ground spawn', '', 'The Crypt of Dalnir', 'Lost Scroll'],
        ['ground spawn', '', 'The Plane of Sky', 'Book of Charm and Sacrifice'],
        ['combine in the bag, then give', 'Mizzle Gepple', "Ak'Anon", '2nd Piece of Staff', ['Spoon', 'The One Key', 'Lost Scroll', 'Book of Charm and Sacrifice']],
        ['charm and give the dull diamond', 'a spectral librarian', 'Kaesora', 'Enchanted Diamond'],
        ['charm and give the dull ruby', 'a wraith of Jaxion', 'City of Mist', 'Enchanted Ruby'],
        ['charm and give the dull emerald', 'Impaler Tzilug', 'The Overthere', 'Enchanted Emerald'],
        ['charm and give the dull sapphire', 'Felia Goldenwing', 'The Skyfire Mountains', 'Enchanted Sapphire'],
        ['combine in the bag, then give', 'Nadia Starfeast', "Tomar's Terrorfields", '3rd Piece of Staff', ['Enchanted Diamond', 'Enchanted Ruby', 'Enchanted Emerald', 'Enchanted Sapphire']],
        ['kill', 'a wraith of a shissir', 'The Plane of Fear', 'Head of the Serpent'],
        ['kill', 'the ghost of Kindle', 'The Hole', 'Essence of a Ghost'],
        ['kill', 'a forsaken revenant', 'The Plane of Hate', 'Essence of a Vampire'],
        ['kill', 'The Tangrin', 'The Field of Bone', 'Sands of the Mystics'],
        ['combine in the bag, then give', 'Polzin Mrid', 'The Hole', '4th Piece of Staff', ['Head of the Serpent', 'Essence of a Ghost', 'Essence of a Vampire', 'Sands of the Mystics']],
        ['combine the four pieces, then give', 'Jeb Lumsed', 'The Burning Wood', 'Staff of the Serpent', ['1st Piece of Staff', '2nd Piece of Staff', '3rd Piece of Staff', '4th Piece of Staff']]
    ], 'Show Jeb’s Seal to each of the four staff masters to get the bag for their part. The wiki notes the Shissir wraith may only spawn in the public zone.'),
    quest('Warrior', 'Warrior epic', 'Warrior_Epic_Quest', ['Jagged Blade of War', 'Blade of Strategy', 'Blade of Tactics'], true, [
        ['talk to', 'Kargek Redblade', 'East Freeport', 'Wax Sealed Note'],
        ['give', 'Oknoggin Stonesmacker', 'The Feerrott', 'Tiny Lute', ['Wax Sealed Note']],
        ['give', 'Kargek Redblade', 'East Freeport', "Redblade's Legacy", ['Tiny Lute']],
        ['give', 'Tenal Redblade', 'East Karana', 'Totem of the Freezing War', ["Redblade's Legacy"]],
        ['kill', 'a goblin wizard', 'The Permafrost Caverns', 'Heart of Frost'],
        ['give', 'Tenal Redblade', 'East Karana', 'Totem of Fiery War', ['Totem of the Freezing War', 'Heart of Frost']],
        ['kill Lord Nagafen, or in Skyfire', 'Talendor', 'The Skyfire Mountains', 'Red Dragon Scales'],
        ['kill Hoshkar, or in Skyfire', 'Severilous', 'The Skyfire Mountains', 'Green Dragon Scales'],
        ['give', 'Tenal Redblade', 'East Karana', 'Mark of the Sword', ['Totem of Fiery War', 'Red Dragon Scales', 'Green Dragon Scales']],
        ['kill', 'Maestro of Rancor', 'The Plane of Hate', 'Hand of the Maestro'],
        ['give', 'Tenal Redblade', 'East Karana', "Tenal's note to Kargek", ['Mark of the Sword', 'Hand of the Maestro']],
        ['kill', 'The Spiroc Lord', 'The Plane of Sky', 'Spiroc Wingblade'],
        ['give', 'Kargek Redblade', 'East Freeport', 'Red Scabbard', ["Tenal's note to Kargek", 'Spiroc Wingblade']],
        ['kill', 'Denken Strongpick', 'Ocean of Tears', 'Ancient Sword Blade'],
        ['kill', 'Queen Velazul Di`Zok', 'Chardok', 'Ancient Blade'],
        ['ground spawn on the chessboard', '', 'Timorous Deep', 'Severely Damaged Dragon Head Hilt'],
        ['kill', 'Fright / Dread / Terror', 'The Plane of Fear', 'Ball of Everliving Golem'],
        ['kill', 'a mountain giant patriarch', 'The Dreadlands', 'Giant Sized Monocle'],
        ['give', 'Mentrax Mountainbone', 'Frontier Mountains', 'Rejesiam Ore', ['Giant Sized Monocle']],
        ['give', 'Wenden Blackhammer', 'East Freeport', 'Finely Crafted Dragon Head Hilt', ['Severely Damaged Dragon Head Hilt', 'Rejesiam Ore', 'Ball of Everliving Golem']],
        ['ground spawn on the lake floor', '', 'Lake Rathetear', 'Unjeweled Dragon Head Hilt'],
        ['buy or loot', '', 'East Commonlands sellers', 'Diamond'], ['buy or loot', '', 'East Commonlands sellers', 'Jacinth'], ['buy or loot', '', 'East Commonlands sellers', 'Black Sapphire'],
        ['give', 'Wenden Blackhammer', 'East Freeport', 'Jeweled Dragon Head Hilt', ['Unjeweled Dragon Head Hilt', 'Diamond', 'Jacinth', 'Black Sapphire']],
        ['combine in the scabbard', '', '', 'Jagged Blade of War', ['Red Scabbard', 'Ancient Sword Blade', 'Ancient Blade', 'Finely Crafted Dragon Head Hilt', 'Jeweled Dragon Head Hilt']]
    ], 'The wiki confirms Denken Strongpick drops the Ancient Sword Blade in Legends. Combining the finished blade in the scabbard splits it into the Blades of Strategy and Tactics.'),
    quest('Bard', 'Bard epic', 'Bard_Epic_Quest', ['Singing Short Sword'], false, [
        ['kill', 'Quag Maelstrom', 'Ocean of Tears', 'Alluring Horn'], ['kill', 'Blackwing', 'Rathe Mountains', 'Onyx Drake Gut'], ['talk to', 'Baenar Swiftsong', 'South Karana', 'Solusek Mining Company Invoice'],
        ['kill', 'Nezekezena / Phurzikon', 'The Burning Wood', 'Red Wurm Gut'], ['kill', 'Phinigel Autropos', 'Kedge Keep', 'Kedge Backbone'], ['kill', 'a drolvarg warlord', KARNOR, 'Petrified Werewolf Skull'],
        ['kill', 'Eldrig the Old', 'The Skyfire Mountains', 'Chromodrac Gut'], ['kill', 'an amygdalan warrior', 'The Plane of Fear', 'Amygdalan Tendril'], ['talk to', 'Konia Swiftfoot', 'West Karana', 'Torch of Misty'],
        ['kill a red dragon for', '', '', 'Red Dragon Scales'], ['kill a white dragon for', '', '', 'White Dragon Scales']], 'Blackwing, the Burning Wood wurms and Eldrig each also drop Maestro’s Symphony Page 25.'),
    quest('Beastlord', 'Beastlord epic', 'Beastlord_Epic_Quest', ['Claw of the Savage Spirit'], false, [
        ['talk to', 'Grand Animist', 'The Field of Bone', 'Official Seal of the Khati Sha'], ['kill the spirit near Scout Noglak', '', 'The Feerrott', 'Totem of the Spider'], ['kill', 'Icebound Spirit', 'The Permafrost Caverns', 'Totem of the Ice Bear'],
        ['kill', 'a skeletal warlord', KARNOR, 'Ancient War Commendation'], ['kill', 'Spirit of Rage', 'The Emerald Jungle', 'Totem of the Gorilla'], ['kill the spirit near Scout Rauntiq', '', 'Lesser Faydark', 'Totem of the Wolf'],
        ['kill', 'Spirit of Torment', 'Stonebrunt Mountains', 'Totem of the Watcher'], ['kill the spirit near Scout ODyer', '', 'The Swamp of No Hope', 'Totem of the Alligator'], ['kill the six images near Scout Shmoj', '', 'Timorous Deep', 'Shards of Broken Glass']]),
    quest('Berserker', 'Berserker epic', 'Berserker_Epic_Quest', ['Kerasian Axe of Ire'], false, [
        ['kill', 'a reeking skunk', 'Toxxulia Forest', 'Skunk Scent Gland'], ['kill', 'a gnashing kobold', 'Stonebrunt Mountains', 'Gnashing Kobold Paw'], ['kill', 'Praklion of the Cauldron', "Dagnor's Cauldron", "Treanik's Tarnished Axe"], ['finish the Trial of Strategy', '', "Dagnor's Cauldron", 'A Bone Trinket'],
        ['kill the image from Mardic Crimsonsteel', '', 'The Field of Bone', 'Axe of Lost Souls'], ['kill', 'Impervious Bloodbeast', LOIO, 'Bloodbeast Tooth'], ['kill', 'Lingering Axefall', LOIO, 'Bore Axes of the Spirit'],
        ['earn from Keras McArik', '', LOIO, 'Medal of Mirages'], ['earn from Keras McArik', '', LOIO, 'Medal of Strategy'], ['earn from Keras McArik', '', LOIO, 'Medal of Hunting'], ['earn from Keras McArik', '', LOIO, 'Medal of Blood'], ['earn from Keras McArik', '', LOIO, 'Medal of Mastery'],
        ['pay the Lurking Hopeful, then kill', 'Raving Goblinmaster', 'The Warsliks Woods', "Maniac's Garbled Tome"], ['kill', 'an ireblind imp', 'The Plane of Fear', 'Burning Essence of Rage'], ['kill', 'a mountain giant patriarch', 'The Dreadlands', 'Giant Sized Monocle']]),
    quest('Cleric', 'Cleric epic', 'Cleric_Epic_Quest', ['Water Sprinkler of Nem Ankh'], false, [
        ['kill', 'Lord Bergurgle', 'Lake Rathetear', "Lord Bergurgle's Crown"], ['do the quest of Natasha Whitewater', '', 'Lake Rathetear', 'Oil of Fennin Ro'], ['kill', 'Lord Gimblox', "Solusek's Eye", "Lord Gimblox's Signet Ring"],
        ['kill mobs until you have four', '', 'The Skyfire Mountains', 'Pearlescent Fragment'], ['kill', 'Overking Bathezid', 'Chardok', 'Singed Scroll'], ['kill', 'Ixiblat Fer', 'The Burning Wood', 'Sceptre of Ixiblat Fer']]),
    quest('Magician', 'Magician epic', 'Magician_Epic_Quest', ['Orb of Mastery'], false, [
        ['kill', 'an enraged dread wolf', 'Kithicor Forest', "Torn Page of Magi'kot pg. 1"], ['kill', 'a tentacle terror', 'The Estate of Unrest', "Torn Page of Magi'kot pg. 2"], ['kill', 'a bloodthirsty ghoul', GUK, "Torn Page of Magi'kot pg. 3"], ['give', "Jahsohn Ak`sot", 'West Commonlands', "Words of Magi'kot", ["Torn Page of Magi'kot pg. 1", "Torn Page of Magi'kot pg. 2", "Torn Page of Magi'kot pg. 3"]],
        ['kill alligators in Cazic-Thule for the four torn pages, then give', 'Akksstaff', 'Najena', 'Words of Mastery'],
        ['kill', 'a faerie guard', 'Lesser Faydark', 'Power of Earth'], ['kill', 'a gypsy dancer', 'The Castle of Mistmoore', 'Power of Wind'], ['kill', 'a lava elemental / a blazing elemental', "Solusek's Eye", 'Power of Fire'], ['kill', 'a famished ravener / a hungered ravener / a gorged ravener', 'Kaesora', 'Power of Water'], ['give', 'Walnan', 'Butcherblock Mountains', 'Power of the Elements', ['Power of Earth', 'Power of Wind', 'Power of Fire', 'Power of Water']],
        ['give', 'Rykas', 'Lake Rathetear', 'Power of the Orb', ["Words of Magi'kot", 'Power of the Elements', 'Words of Mastery']],
        ['kill', 'Undertow', 'Kedge Keep', 'Blazing Wand'], ['kill', 'Phinigel Autropos', 'Kedge Keep', 'Staff of Elemental Mastery: Water'], ['kill', "Magi P`Tasa", 'The Plane of Hate', 'Staff of Elemental Mastery: Earth'], ['kill', 'Gylton / Phurzikon / Nezekezena', 'The Burning Wood', 'Burning Embers'], ['kill', 'Slixin Klex', 'The Burning Wood', 'Dirt of Underfoot'],
        ['kill', "Neh`Ashiir", 'City of Mist', 'Torch of the Elements'], ['kill', 'Quillmane', 'South Karana', 'Pegasus Feather Cloak'], ['loot on the seventh island', '', 'The Plane of Sky', 'Crown of Elemental Mastery'], ['loot', '', 'The Hole', 'Elemental Binder'], ['talk to', 'Tarbul Earthstrider', 'East Karana', 'Rain of Karana'],
        ['give', 'Jinalis Andir', "Dagnor's Cauldron", 'Element of Water'], ['give', 'Tiblner Milnik', 'The Overthere', 'Element of Earth'], ['give', 'Kihun Solstin', 'The Plane of Sky', 'Element of Wind'], ['give the four Elements to', 'Master of Elements', 'The Plane of Sky', 'Orb of Mastery', ['Power of the Orb', 'Element of Water', 'Element of Earth', 'Element of Wind']]]),
    quest('Monk', 'Monk epic', 'Monk_Epic_Quest', ['Celestial Fists'], false, [
        ['kill', 'Eejag', 'The Lavastorm Mountains', 'Charred Scale'], ['kill', 'Raster of Guk', GUK, 'The Idol'], ['kill', 'an iksar betrayer', 'Chardok', 'A Metal Pipe (Fi)'], ['kill', 'a drolvarg pawbuster', KARNOR, 'A Metal Pipe (Zan)'],
        ['kill named mobs', '', 'The Skyfire Mountains', 'Immortals'], ['kill', 'Gwan', 'The Plane of Sky', 'Breath of Gwan'], ['kill Vorash, then', 'Xenevorash', LOIO, 'Demon Fangs']]),
    quest('Necromancer', 'Necromancer epic', 'Necromancer_Epic_Quest', ['Scythe of the Shadowed Soul'], false, [
        ['kill', 'Sir Edwin Motte', 'Lake Rathetear', 'Head of Sir Edwin Motte'], ['give', 'Kazen Fecae', 'Lake Rathetear', 'Symbol of the Apprentice', ['Head of Sir Edwin Motte']], ['kill', 'Najena', 'Najena', 'Flowing Black Robe'], ['kill', "Grand Herbalist Mak`ha", 'Chardok', 'Manisi Herb'],
        ['kill Cazic-Thule or the golems', 'Cazic-Thule', 'The Plane of Fear', 'Slime Blood of Cazic Thule'], ['kill the mini-bosses', '', 'The Plane of Hate', 'Eye of Innoruuk'], ['kill', 'Keeper of Souls', 'The Plane of Sky', 'Black Silk Cape']]),
    quest('Paladin', 'Paladin epic', 'Paladin_Epic_Quest', ['Fiery Defender'], false, [
        ['kill', 'the froglok shin lord', 'The City of Guk', 'Ghoulbane'], ['do the quest of the peasant woman and Joshua', '', 'West Freeport', 'Bucket of Pure Water'], ['do the quest of Jark and Nella Stonebraids', '', 'North Kaladim', 'Pure Crystal'],
        ['say “I am a Paladin” to and kill', 'Kirak Vil', 'The Nektulos Forest', 'Tainted Darksteel Shield'], ['kill', 'Keeper of the Tombs', 'The Hole', 'Tainted Darksteel Sword'], ['kill', 'a thought destroyer', 'The Plane of Hate', 'Tainted Darksteel Breastplate'],
        ['give', 'Reklon Gnallen', 'Erudin', 'Gleaming Crested Breastplate'], ['give', 'Reklon Gnallen', 'Erudin', 'Gleaming Crested Sword']]),
    quest('Ranger', 'Ranger epic', 'Ranger_Epic_Quest', ['Swiftwind', 'Earthcaller'], false, [...forage, ['forage', '', "Tomar's Terrorfields", 'Rose of Firiona'], ['kill the mini-bosses or', 'Innoruuk', 'The Plane of Hate', 'Shattered Emerald of Corruption'], ['kill', 'an essence tamer', 'The Plane of Sky', 'Swirling Sphere of Color']]),
    quest('Rogue', 'Rogue epic', 'Rogue_Epic_Quest', ['Ragebringer'], false, [
        ['pickpocket', 'Founy Jestands', 'North Kaladim', 'Stained Parchment Top'], ['pickpocket', "Tani N`Mar", 'Neriak', 'Stained Parchment Bottom'], ['do the parchment quest', '', 'Steamfont Mountains', 'Tattered Parchment'], ['kill', 'Karg Icebear', 'Everfrost Peaks', 'Gigantic Zweihander'],
        ['kill', 'the froglok king', GUK, 'Mithril Two-Handed Sword'], ['kill', "Oracle of K`Arnon", 'Ocean of Tears', 'Robe of the Oracle'], ['kill', 'The Ishva Mal', 'The Lair of the Splitpaw', 'Robe of the Ishva'], ['kill', 'Phinigel Autropos', 'Kedge Keep', 'Robe of the Kedge'], ['ground spawn', '', 'The Plane of Hate', 'Book of Souls']]),
    quest('Shadow Knight', 'Shadow Knight epic', 'Shadow_Knight_Epic_Quest', ["Innoruuk's Curse"], false, [
        ['kill', 'the froglok shin lord', 'The City of Guk', 'Ghoulbane'], ['kill', 'Rharzar', 'Rathe Mountains', 'Drake Spine'], ['buy', '', '', 'Platinum Bar'], ['kill', 'Cazic-Thule', 'The Plane of Fear', 'Soul Leech, Dark Sword of Blood'], ['kill', 'an ashenbone drake', 'The Plane of Hate', 'Decrepit Hide'],
        ['loot', '', 'The Plane of Sky', 'Blade of Abrogation'], ['kill the mimic by the bank', '', 'The Hole', 'Cell Key'], ['kill', 'Kyrenna', 'The Hole', 'Blood of Kyrenna'], ['kill', 'Mummy of Glohnor', 'The Hole', 'Head of Glohnor']]),
    quest('Shaman', 'Shaman epic', 'Shaman_Epic_Quest', ['Spear of Fate'], false, [
        ['kill', 'Peg Leg', 'Butcherblock Mountains', 'Tiny Gem'], ['give', 'Bondl Felligan', 'North Freeport', 'Opaque Gem', ['Tiny Gem']], ['do the spirit quest of Ooglyn', '', "Erud's Crossing", 'Small Gem'], ['kill', 'Glaron the Wicked', 'Rathe Mountains', 'Envy'], ['kill', 'Glaron the Wicked', 'Rathe Mountains', 'Woe'], ['kill', 'Tabien the Goodly', 'Rathe Mountains', "Marr's Promise"], ['give', 'a wandering spirit', 'West Karana', 'Sparkling Gem'],
        ['kill', 'Black Dire', 'The Castle of Mistmoore', 'Black Dire Pelt'], ['do the Spirit Sentinel quest', '', 'The Emerald Jungle', 'Black Fur Boots'], ['ground spawn', '', 'City of Mist', 'Icon of the High Scale'], ['kill', 'Lord Ghiosk', 'City of Mist', 'Historic Article'], ['kill', 'Lord Ghiosk', 'City of Mist', "Head Housekeeper's Log"], ['kill', 'Lord Ghiosk', 'City of Mist', 'Crusades of the High Scale'], ['kill', 'High Scale Kirn', 'The Hole', 'Engraved Ring'], ['kill Fright, Dread or Terror, then', 'an iksar broodling', 'The Plane of Fear', "Child's Tear"]]),
    quest('Wizard', 'Wizard epic', 'Wizard_Epic_Quest', ['Staff of the Four'], false, [
        ['do the quest of Dargon', '', 'Halas', "Ro's Breath"], ['do the quest of Kandin Firepot', '', 'Butcherblock Mountains', 'Staff of Gabstik'], ['kill', 'Phinigel Autropos', 'Kedge Keep', 'Blue Crystal Staff'], ['kill', 'Drusella Sathir', KARNOR, 'Gnarled Staff'], ['kill the broken golem, then', 'an enraged golem', 'The Plane of Fear', 'Green Oil'], ['finish with Solomen', '', 'Halas', 'Staff of the Four', ["Ro's Breath", 'Staff of Gabstik', 'Blue Crystal Staff', 'Gnarled Staff', 'Green Oil']]])
];

export const KEYS = [
    quest('key-nektropos', 'Nektropos Castle: Be Our Guest', 'Hate,_Betrayal,_and_Trust', ['Be Our Guest'], true, [
        ['kill', 'Corrupted Kedgespawn', 'Lake Nerius', 'Ancient Signet Ring of House Everling'], ['give', 'Retainer Ozval', 'Lake Nerius', '', ['Ancient Signet Ring of House Everling']],
        ['hail, then say “Ozval sent me” to', 'Merchant Tyslin', 'Northern Felwithe', 'Peerless Sapphire'], ['hail, then say “Ozval sent me” to', 'Rylin Coil', "Ak'Anon", 'Exquisite Gem Setter'],
        ['give', 'Retainer Ozval', 'Lake Nerius', '', ['Peerless Sapphire', 'Exquisite Gem Setter']], ['hail, then say “swear” to', 'High Priestess of Ulkorruuk', 'Plane of Hate', 'Blessing of the Betrayer'],
        ['give', 'Retainer Ozval', 'Lake Nerius', '', ['Blessing of the Betrayer']]], 'Level 46 and up, so finish it before you reincarnate. Talk to Retainer Ozval first. Use the normal Plane of Hate, not a raid, and do not hide or sneak when you talk to the High Priestess. You hand in the signet ring, so do not plan on wearing that one.'),
    quest('key-charasis', 'Howling Stones: Key to Charasis', 'Key_to_Charasis_Quest', ['Key to Charasis'], true, [
        ['kill', 'Xalgoz', 'Kaesora', 'Xalgozian Fang'], ['kill', 'Chancellor of Di`zok', LOIO, 'Green Jade Chokidai Prod'],
        ['give', 'Dugroz', 'Swamp of No Hope', 'Key to Charasis', ['Xalgozian Fang', 'Green Jade Chokidai Prod']]], 'Level 40 and up. The green prod is the one to hand in. Give both to Dugroz, not to his pet beside him. In The Overthere, hold the key on your cursor and click the red sphere.'),
    quest('key-hole', 'The Hole: Hole Key', 'Hole_Key', ['Hole Key'], true, [['buy from', 'Rallia Hapera', 'Paineel', 'Hole Key']], 'About 105 platinum, and Heretics must be at least apprehensive toward you. The wiki lists ways to raise that.'),
    quest('key-paineel', 'Paineel: Bone Crafted Key', 'Bone_Crafted_Key', ['Bone Crafted Key'], true, [['say “need” to one of the skeleton guards', '', 'Paineel', 'Bone Crafted Key']], 'Free once Heretics are at least amiable toward you. Click the rock at the lift with the key on your cursor.'),
    quest('key-sebilis', 'Old Sebilis: Trakanon Idol', 'Sebilis_and_Veeshan%27s_Peak_Key_Quest', ['Trakanon Idol'], true, [
        ['kill', 'a froglok forager', "Trakanon's Teeth", 'Medallion of the Kunzar'], ['kill', 'a froglok hunter', "Trakanon's Teeth", 'Medallion of the Nathsar'],
        ['give', 'Emperor Ganak', "Trakanon's Teeth", 'Trakanon Idol', ['Medallion of the Kunzar', 'Medallion of the Nathsar']]], 'Level 25 and up. The two frogloks spawn one after the other.'),
    quest('key-veeshan', "Veeshan's Peak: Defiled Key to the Peak", 'Sebilis_and_Veeshan%27s_Peak_Key_Quest', ['Defiled Key to the Peak', 'Key of Veeshan'], true, [
        ['kill (raid)', 'Trakanon', 'The Ruins of Sebilis', "Trakanon's Tooth"], ['give', 'Emperor Ganak', "Trakanon's Teeth", "Uncorrupted Key to Veeshan's Peak", ["Trakanon's Tooth"]],
        ['kill (raid)', 'Watch Captain Troveg', KARNOR, 'Head of Troveg'], ['kill the protector golems, open the chest (raid)', '', KARNOR, 'Runic Golem Core'], ['give', 'Packleader Tomar', "Tomar's Terrorfields", 'Drolvarg Disguise', ['Head of Troveg', 'Runic Golem Core']],
        ['kill (raid)', 'Drusella Sathir', KARNOR, 'Blackened Crystal Heart'], ['combine in the key', '', '', 'Defiled Key to the Peak', ["Uncorrupted Key to Veeshan's Peak", 'Drolvarg Disguise', 'Blackened Crystal Heart']]], 'Level 50 and up. The wiki says someone in the group must be able to sneak for the Tomar step.')
];
