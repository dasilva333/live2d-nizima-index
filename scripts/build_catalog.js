import fs from 'fs';
import path from 'path';

const BASE_NIZIMA_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\nizima';
const INDEX_DIR       = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\live2d-nizima-index';
const THUMBNAILS_DIR  = path.join(INDEX_DIR, 'thumbnails');
const TAGS_CACHE_PATH = path.join(INDEX_DIR, 'tags_cache.json');
const META_STORE_DIR  = path.join(BASE_NIZIMA_DIR, 'metadata_store', 'json');
const DOWNLOADS_DIR   = path.join(BASE_NIZIMA_DIR, 'poller', 'downloads');

const COLLECTIONS = [
    { name: 'Initial Batch',             folder: 'initial_collection' },
    { name: 'Richard Collection',        folder: 'richard_collection' },
    { name: 'Kyo Collection',            folder: 'kyo_collection' },
    { name: 'Shinobu Collection',        folder: 'shinobu_collection' },
    { name: 'Nana Collection',           folder: 'nana_collection' },
    { name: 'Shinobu Second Collection', folder: 'shinobu_second_collection' },
    { name: 'Poller Collection',         folder: 'poller_collection' },
];

function loadMetadata(itemId) {
    // Check poller downloads sidecar
    const sidecarPath = path.join(DOWNLOADS_DIR, `nizima_${itemId}.json`);
    if (fs.existsSync(sidecarPath)) {
        try { return JSON.parse(fs.readFileSync(sidecarPath, 'utf-8')); } catch (_) {}
    }
    // Check metadata_store/json
    const storePath = path.join(META_STORE_DIR, `${itemId}.json`);
    if (fs.existsSync(storePath)) {
        try { return JSON.parse(fs.readFileSync(storePath, 'utf-8')); } catch (_) {}
    }
    return null;
}

function determineTier(meta) {
    if (!meta) return { tierName: '💎 Exclusive 1-of-1', code: 'EXCLUSIVE_1OF1' };

    const isBlocked   = meta.isBlocked === true;
    const canPurchase = meta.canPurchase !== false;
    const isViewOnly  = meta.isViewOnly === true;
    const isLimited   = meta.isLimitedAmount === true;
    const limitedNum  = typeof meta.limitedNumber === 'number' ? meta.limitedNumber : (isLimited ? 1 : 0);
    const isSold      = meta.isSoldAtLeastOne === true;

    if (isBlocked || !canPurchase) return { tierName: '🔴 Mythic Extinct', code: 'MYTHIC' };
    if (isViewOnly || (isLimited && limitedNum === 1 && isSold)) return { tierName: '👑 Vaulted (Sold Out)', code: 'VAULTED' };
    if (isLimited && limitedNum === 1 && !isSold) return { tierName: '💎 Exclusive 1-of-1', code: 'EXCLUSIVE_1OF1' };
    if (isLimited && limitedNum > 1) return { tierName: '🔷 Limited Batch', code: 'LIMITED_BATCH' };
    return { tierName: '🌸 Common Mass Edition', code: 'COMMON' };
}

function detectGender(meta, tagArray) {
    const officialTags = (meta?.tagList || []).map(t => t.name);
    const title = meta?.title || '';

    const femaleOfficial = officialTags.some(t => ['女の子', '女性', '少女', '女子'].includes(t)) || /女の子|女性|少女|女子/.test(title);
    const maleOfficial   = officialTags.some(t => ['男の子', '男性', 'イケメン', '男の娘', 'ショタ'].includes(t)) || /男の子|男性|イケメン|ショタ/.test(title);

    const is1girl = tagArray.includes('1girl');
    const is1boy  = tagArray.includes('1boy');

    if (maleOfficial || is1boy) return 'Male 👨';
    if (femaleOfficial || is1girl) return 'Female 👩';
    return 'Unspecified / Item 📦';
}

async function main() {
    console.log('🚀 Building Nizima catalog with Exclusivity Tiers & Gender Detection...');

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
        if (!fs.existsSync(colDir)) continue;

        const zips = fs.readdirSync(colDir).filter(f => f.endsWith('.zip'));
        totalZips += zips.length;
        console.log(`  ${col.name}: ${zips.length} archives`);

        for (const zip of zips) {
            const itemId = zip.replace(/^nizima_/, '').replace(/\.zip$/, '');
            const thumbPath = path.join(THUMBNAILS_DIR, `nizima_${itemId}.png`);
            const hasThumb = fs.existsSync(thumbPath);
            const tagArray = tagsCache[`nizima_${itemId}`] || tagsCache[itemId] || [];

            const meta = loadMetadata(itemId);
            const tierInfo = determineTier(meta);
            const gender = detectGender(meta, tagArray);

            const entry = {
                id: `nizima_${itemId}`,
                item_id: itemId,
                title: meta?.title || `Model #${itemId}`,
                collection: col.name,
                folder: col.folder,
                tier: tierInfo.tierName,
                tier_code: tierInfo.code,
                gender: gender,
                zip: `nizima/${col.folder}/${zip}`,
                thumbnail: hasThumb ? `thumbnails/nizima_${itemId}.png` : null,
                tags: tagArray,
                source_url: `https://nizima.com/Item/DetailItem/${itemId}`,
                has_source_files: !!(meta?.itemContentDetails && meta?.itemContentDetails['オリジナルデータ'])
            };

            characterList.push(entry);
            fileMap[`nizima_${itemId}`] = {
                collection: col.folder,
                zip: zip,
                item_id: itemId,
                tier: tierInfo.tierName,
                gender: gender,
                has_thumbnail: hasThumb,
                tag_count: tagArray.length,
            };
        }
    }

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
