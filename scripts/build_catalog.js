import fs from 'fs';
import path from 'path';

const BASE_NIZIMA_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\nizima';
const INDEX_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\live2d-nizima-index';
const THUMBNAILS_DIR = path.join(INDEX_DIR, 'thumbnails');
const TAGS_CACHE_PATH = path.join(INDEX_DIR, 'tags_cache.json');

const COLLECTIONS = [
    { name: 'Initial Batch',             folder: 'initial_collection' },
    { name: 'Richard Collection',        folder: 'richard_collection' },
    { name: 'Kyo Collection',            folder: 'kyo_collection' },
    { name: 'Shinobu Collection',        folder: 'shinobu_collection' },
    { name: 'Nana Collection',           folder: 'nana_collection' },
    { name: 'Shinobu Second Collection', folder: 'shinobu_second_collection' },
];

function cleanJsonString(str) {
    if (str.charCodeAt(0) === 0xFEFF) str = str.slice(1);
    str = str.replace(/(?:^|[^:])\/\/.*$/gm, '');
    str = str.replace(/\/\*[\s\S]*?\*\//g, '');
    str = str.replace(/,(\s*[\]}])/g, '$1');
    return str;
}

function findModel3Recursive(dir) {
    try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const e of entries) {
            if (e.isFile() && e.name.endsWith('.model3.json')) return path.join(dir, e.name);
        }
        for (const e of entries) {
            if (e.isDirectory()) {
                const res = findModel3Recursive(path.join(dir, e.name));
                if (res) return res;
            }
        }
    } catch (_) {}
    return null;
}

function parseModel3(model3Path) {
    try {
        const raw = fs.readFileSync(model3Path, 'utf-8');
        return JSON.parse(cleanJsonString(raw));
    } catch (_) { return null; }
}

async function main() {
    console.log('🚀 Building Nizima catalog...');

    // Load tags cache
    let tagsCache = {};
    if (fs.existsSync(TAGS_CACHE_PATH)) {
        tagsCache = JSON.parse(fs.readFileSync(TAGS_CACHE_PATH, 'utf-8'));
    }
    console.log(`  Loaded ${Object.keys(tagsCache).length} entries from tags_cache.json`);

    const characterList = [];
    const fileMap = {};
    let totalZips = 0;

    for (const col of COLLECTIONS) {
        const colDir = path.join(BASE_NIZIMA_DIR, col.folder);
        if (!fs.existsSync(colDir)) { console.log(`  Skipping missing: ${col.folder}`); continue; }

        const zips = fs.readdirSync(colDir).filter(f => f.endsWith('.zip'));
        totalZips += zips.length;
        console.log(`  ${col.name}: ${zips.length} archives`);

        for (const zip of zips) {
            const itemId = zip.replace(/^nizima_/, '').replace(/\.zip$/, '');
            const thumbPath = path.join(THUMBNAILS_DIR, `nizima_${itemId}.png`);
            const hasThumb = fs.existsSync(thumbPath);
            const tagArray = tagsCache[`nizima_${itemId}`] || tagsCache[itemId] || null;
            const tagEntry = tagArray ? { tags: tagArray, rating: null } : null;

            // Try to get metadata from an unpacked copy if one exists (it won't now), 
            // or from the zip-adjacent model3 — we'll just build from what we have
            const entry = {
                id: `nizima_${itemId}`,
                item_id: itemId,
                collection: col.name,
                folder: col.folder,
                zip: `nizima/${col.folder}/${zip}`,
                thumbnail: hasThumb ? `thumbnails/nizima_${itemId}.png` : null,
                tags: tagEntry ? tagEntry.tags : [],
                rating: tagEntry ? tagEntry.rating : null,
                source_url: `https://nizima.com/Item/DetailItem/${itemId}`,
            };

            characterList.push(entry);
            fileMap[`nizima_${itemId}`] = {
                collection: col.folder,
                zip: zip,
                item_id: itemId,
                has_thumbnail: hasThumb,
                tag_count: (entry.tags || []).length,
            };
        }
    }

    // Write outputs
    const charListPath = path.join(INDEX_DIR, 'character_list.json');
    const fileMapPath  = path.join(INDEX_DIR, 'file_map.json');

    fs.writeFileSync(charListPath, JSON.stringify(characterList, null, 2), 'utf-8');
    fs.writeFileSync(fileMapPath,  JSON.stringify(fileMap,        null, 2), 'utf-8');

    console.log(`\n✅ Catalog rebuilt:`);
    console.log(`   Total models: ${characterList.length}`);
    console.log(`   With thumbnails: ${characterList.filter(c => c.thumbnail).length}`);
    console.log(`   With tags: ${characterList.filter(c => (c.tags || []).length > 0).length}`);
    console.log(`   Total zip archives: ${totalZips}`);
    console.log(`   Saved: character_list.json + file_map.json`);
}

main();
